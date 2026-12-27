import { expect, test } from "bun:test";
import type { Session } from "../../packages/core";
import { phoneFlow } from "./flow";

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
