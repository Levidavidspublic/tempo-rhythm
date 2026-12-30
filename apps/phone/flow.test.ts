import { expect, setSystemTime, test } from "bun:test";
import type { Session } from "../../packages/core";
import { phoneFlow } from "./flow";
import { createSession } from "./session";

test("the transport blocks pending accounts and discards late answers after identity or token changes", async () => {
  let calls = 0;
  let bearer = "Bearer " + crypto.randomUUID();
  const account = {user:{id:"first"},profile:{onboardedAt:1}};
  let session = {status:"restricted",account} as Session;
  const server = Bun.serve({hostname:"127.0.0.1",port:0,fetch() {
    calls++;
    if (calls === 1) session = {...session};
    else bearer = "Bearer " + crypto.randomUUID();
    return Response.json({text:"old answer"});
  }});
  try {
    const flow = phoneFlow(() => session, () => bearer, true, server.url.origin);
    await expect(flow.ask({text:"list"})).rejects.toMatchObject({code:"approval"});
    expect(calls).toBe(0);
    session = {status:"approved",account} as Session;
    await expect(flow.ask({text:"list"})).rejects.toBeDefined();
    await expect(flow.ask({text:"list"})).rejects.toBeDefined();
    expect(calls).toBe(2);
  } finally { server.stop(true); }
});

test("renewal cannot replay the first person's question as a second approved person", async () => {
  let calls = 0;
  const approved = (id:string) => ({status:"approved",account:{user:{id},profile:{onboardedAt:1}}} as Session);
  let current = approved("first");
  const bearer = "Bearer " + crypto.randomUUID();
  const server = Bun.serve({hostname:"127.0.0.1",port:0,fetch() {
    calls++;
    return Response.json({error:"session"},{status:401});
  }});
  try {
    const flow = phoneFlow(() => current, () => bearer, true, server.url.origin, async () => {
      current = approved("second");
      return true;
    });
    await expect(flow.ask({text:"My own list"})).rejects.toMatchObject({code:"session"});
    expect(calls).toBe(1);
  } finally { server.stop(true); }
});

test("Coach waiting asks for pending Coach proposals under the current session only", async () => {
  let request:unknown;
  const session = {status:"approved",account:{user:{id:"first"},profile:{onboardedAt:1}}} as Session;
  const bearer = "Bearer " + crypto.randomUUID();
  const server = Bun.serve({hostname:"127.0.0.1",port:0,async fetch(req) {
    if (!req.url.endsWith("/api/flow/coach") || req.headers.get("x-tempo-session") !== "1" ||
        req.headers.get("cookie") !== "insforge_access_token=" + bearer.slice(7)) return new Response(null,{status:403});
    request = await req.json();
    const card = {id:"ask",from:{area:"coach"},status:"pending"};
    return Response.json({proposals:[card,{...card,id:"gone",status:"accepted"},{...card,id:"other",from:{area:"capture"}}]});
  }});
  try {
    const flow = phoneFlow(() => session, () => bearer, true, server.url.origin);
    expect((await flow.coachWaiting()).proposals.map(card => card.id)).toEqual(["ask"]);
    expect(request).toEqual({op:"proposals.list",status:"pending",from:{area:"coach"}});
  } finally {server.stop(true);}
});

test("Coach waiting leaves web day plans to Today, even with a mismatched future start", async () => {
  const session = {status:"approved",account:{user:{id:"first"},profile:{onboardedAt:1}}} as Session;
  const bearer = "Bearer " + crypto.randomUUID();
  const server = Bun.serve({hostname:"127.0.0.1",port:0,fetch() {
    const proposals = ["today:2024-02-29","today:2026-12-31","today:2034-01-01","chat"].map(id => ({
      id,kind:"block",from:{area:"coach",id},status:"pending",payload:{startsAtMs:Date.now()+60000},
    }));
    return Response.json({proposals});
  }});
  try {
    const flow = phoneFlow(() => session, () => bearer, true, server.url.origin);
    expect((await flow.coachWaiting()).proposals.map(c => c.id)).toEqual(["chat"]);
  } finally {server.stop(true);}
});

test("a time that passes during sign-in renewal cannot be accepted on replay", async () => {
  const account = {status:"approved",account:{user:{id:"first"},profile:{onboardedAt:1}}} as Session;
  const bearer = "Bearer " + crypto.randomUUID();
  const startsAtMs = Date.now()+60000;
  const card = {id:"slot",kind:"block",title:"Bind book",from:{area:"coach",id:"thread"},
    status:"pending",payload:{startsAtMs}};
  let attempts = 0;
  const server = Bun.serve({hostname:"127.0.0.1",port:0,async fetch(req) {
    const {op} = await req.json();
    if (op === "proposals.list") return Response.json({proposals:[card]});
    attempts++;
    if (attempts === 1) return Response.json({error:"session"},{status:401});
    return Response.json({proposal:{...card,status:"accepted"}});
  }});
  try {
    const flow = phoneFlow(() => account, () => bearer, true, server.url.origin, async () => {
      setSystemTime(startsAtMs+1);
      return true;
    });
    const s = createSession({flow,coachWaiting:flow.coachWaiting,async resume(){return true;},
      async request(){},async verify(){return true;},async start(){},async today(){return [];},
      async tick(){},async signOut(){}});
    await s.resume();
    await s.decide("slot","accept");
    expect(attempts).toBe(1);
    expect(s.state().cards).toEqual([]);
  } finally {setSystemTime();server.stop(true);}
});

test("the current owner must explicitly accept the current web notice", async()=>{
 const {VERSION}=await import("../web/lib/first-words");
 const session={status:"approved",account:{user:{id:"one"},profile:{onboardedAt:1}}} as Session;
 const requests:string[]=[];
 const server=Bun.serve({hostname:"127.0.0.1",port:0,async fetch(request){
 const {op,owner,version}=await request.json();
 if(new URL(request.url).pathname!=="/api/flow/coach" || request.method!=="POST" ||
 request.headers.get("x-tempo-session")!=="1" || owner!=="one" || version!==VERSION) return new Response(null,{status:400});
 requests.push(op);
 return Response.json({allowed:op==="accept_first_words",owner:requests.length===2?"other":owner,version:requests.length===3?"old":version});
 }});
 try{
 const flow=phoneFlow(()=>session,()=>"Bearer "+crypto.randomUUID(),true,server.url.origin);
 const bearer="Bearer "+crypto.randomUUID();
 const fixed=phoneFlow(()=>session,()=>bearer,true,server.url.origin);
 expect(await fixed.notice()).toBe(false);
 await expect(fixed.notice(true)).rejects.toThrow();
 await expect(fixed.notice(true)).rejects.toThrow();
 expect(await fixed.notice(true)).toBe(true);
 expect(requests).toEqual(["first_words","accept_first_words","accept_first_words","accept_first_words"]);
 await expect(flow.notice()).rejects.toBeDefined();
 }finally{server.stop(true)}
});
