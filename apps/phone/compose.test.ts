import { expect, setSystemTime, test } from "bun:test";
import { createFlow, type Proposal, type Send } from "../../packages/core";
import { createSession } from "./session";
import { LINES } from "../web/lib/ai/dose-lines";

const card: Proposal = {
  id: crypto.randomUUID(), kind: "task", title: "Buy tape", payload: { title: "Buy tape", priority: "high" },
  status: "pending", confidence: 1, why: null, createdAt: 1, undoUntil: null, from: {area:"capture", id:null},
};
async function setup(send: Send, approved = true) {
  const session = createSession({
    async request() {}, async verify() { return approved; }, async start() {},
    async today() { return []; }, async tick() {}, async signOut() {},
    flow: createFlow(send, "UTC"),
  });
  await session.request("reed@example.test");
  await session.verify("123456");
  return session;
}

test("only Accept saves the edit, preserving other proposed fields, and Undo uses that card", async () => {
  const ops: string[] = [];
  let edit: unknown;
  const session = await setup(async (_, init) => {
    const {op, payload} = JSON.parse(init.body);
    ops.push(op);
    if (payload) edit = payload;
    return {ok:true, json:async () => op === "split" ? {proposals:[card], later:["other words"]} :
      {proposal:{...card, status:op === "proposals.accept" ? "accepted" : "undone"}}};
  });
  session.write("capture", "need tape, other words");
  await session.send("capture");
  expect(session.state().later).toEqual(["other words"]);
  session.edit(card.id, "Buy paper tape");
  expect(ops).toEqual(["split"]);
  await session.decide(card.id, "accept");
  expect(edit).toEqual({title:"Buy paper tape",priority:"high"});
  await session.decide(card.id, "undo");
  expect(ops).toEqual(["split","proposals.accept","proposals.undo"]);
});

test("rejection, interrupted response, continued typing and sign out", async () => {
  const pending = Promise.withResolvers<never>();
  const ops: string[] = [];
  const session = await setup(async (path, init) => {
    const {op} = JSON.parse(init.body);
    ops.push(op);
    if (path === "/api/chat") return pending.promise;
    return {ok:true,json:async () => op === "split" ? {proposals:[card], later:[]} :
      {proposal:{...card,status:"rejected"}}};
  });
  session.write("capture","buy tape");
  await session.send("capture");
  await session.decide(card.id,"reject");
  session.write("coach","What is on my list?");
  const wait = session.send("coach");
  session.write("coach","What is on my list? Today.");
  pending.reject(Error());
  await wait;
  expect(session.state().coach).toBe("What is on my list? Today.");
  expect(session.state().error).toContain("connection");
  expect(ops).toEqual(["split","proposals.reject","ask"]);
  await session.signOut();
  expect(session.state().coach).toBe("");
  expect(session.state().cards).toEqual([]);
});

test("fixed help works offline and a waiting account cannot ask or capture", async () => {
  let calls = 0;
  const send = async () => { calls++; throw Error(); };
  const session = await setup(send);
  for (const mode of ["coach","capture"] as const) {
    for (const [words, line] of [["I missed my pill", LINES.dose[0]], ["I want to kill myself", LINES.emergency[0]]] as const) {
      session.write(mode,words);
      await session.send(mode);
      expect(session.state().answer).toContain(line);
    }
  }
  const waiting = await setup(send,false);
  waiting.write("coach","What is on my list?");
  await waiting.send("coach");
  await waiting.send("capture");
  expect(calls).toBe(0);
});

test("Capture sends medicine errands to split and never teaches Coach their context", async () => {
  const ops: string[] = [];
  const session = await setup(async (_, init) => {
    const {op} = JSON.parse(init.body);
    ops.push(op);
    return {ok:true,json:async () => op === "split" ? {proposals:[card],later:[]} :
      {text:"On your list for today: Buy tape.",chatId:null}};
  });
  for (const text of ["buy tape. order more insulin", "pick up my prescription today"]) {
    session.write("capture",text);
    await session.send("capture");
    expect(session.state().earlier).toEqual([]);
    expect(session.state().answer).not.toContain("Quick add");
  }
  session.write("coach","What is on my list?");
  await session.send("coach");
  expect(ops).toEqual(["split","split","ask"]);
  expect(session.state().coach).toBe("");
  expect(session.state().answer).toContain("Buy tape");
  session.write("coach","Remind me at 8 to take my medicine");
  await session.send("coach");
  expect(session.state().answer).not.toContain("Quick add");
});

test("second review cannot duplicate a task and accepts only a distinct edit", async () => {
  const ops:string[] = [];
  const session = await setup(async (_,init) => {
    const {op,id,payload} = JSON.parse(init.body);
    ops.push(op);
    const duplicate = {...card,id:"repeat"};
    return {ok:true,json:async () => op === "split" ? ops.length === 1 ?
      {proposals:[card],later:[]} :
      {proposals:[duplicate],already:[{id:"repeat",title:card.title,twice:true}],later:[]} :
      {proposal:{...card,id,status:"accepted",title:payload?.title ?? card.title}}};
  });
  session.write("capture","buy tape");
  await session.send("capture");
  await session.decide(card.id,"accept");
  await session.send("capture");
  expect(ops).toEqual(["split","proposals.accept"]);
  session.write("capture","buy tape again");
  await session.send("capture");
  await session.decide("repeat","accept");
  session.edit("repeat","  BUY   TAPE ");
  await session.decide("repeat","accept");
  expect(ops).toEqual(["split","proposals.accept","split"]);
  session.edit("repeat","Buy blue tape");
  await session.decide("repeat","accept");
  expect(ops.at(-1)).toBe("proposals.accept");
});

test("a verified account alone gets its drafts and pending edits back after reauthentication", async () => {
  let owner = "first";
  let expired = false;
  const session = createSession({
    async request() {}, async verify() { return true; }, async start() {}, owner: () => owner,
    async today() { return []; }, async tick() {}, async signOut() {},
    async waiting() { return {proposals:owner === "first" ? [card] : []}; },
    flow: createFlow(async () => ({ok:!expired,json:async () => ({error:"session"})}),"UTC"),
  });
  async function login() {
    await session.request("reed@example.test");
    await session.verify("123456");
  }
  await login();
  expect(session.state().cards[0]?.id).toBe(card.id);
  session.edit(card.id,"Buy paper tape");
  session.write("capture","  a long thought  ");
  session.write("coach","another thought");
  expired = true;
  await session.send("capture");
  expect(session.state().screen).toBe("email");
  expect(session.state().capture).toBe("");
  await login();
  expect(session.state().capture).toBe("  a long thought  ");
  expect(session.state().coach).toBe("another thought");
  expect(session.state().cards[0]?.edit).toBe("Buy paper tape");
  await session.send("capture");
  owner = "second";
  await login();
  expect(session.state().capture).toBe("");
  expect(session.state().coach).toBe("");
  expect(session.state().cards).toEqual([]);
  await session.signOut();
  owner = "first";
  await login();
  expect(session.state().capture).toBe("");
  expect(session.state().cards[0]?.edit).toBeUndefined();
});

test("card details use a single deadline and readable event times", async () => {
  const { details } = await import("./details");
  const startsAtMs = new Date(2027,0,5,15,30).getTime();
  const event = details({...card,kind:"event",payload:{startsAtMs, endsAtMs:startsAtMs+3600000}});
  expect(event).toContain("Jan 5");
  expect(event).toContain("3:30");
  expect(event).not.toContain("ms");
  const deadline = details({...card,payload:{dueAt:startsAtMs,dueOn:"2027-01-05"}});
  expect(deadline.match(/Jan 5/g)).toHaveLength(1);
  expect(deadline).not.toContain("2027-");
  expect(details({...card,kind:"page",payload:{body:"Blue glaze",pageType:"plain"}})).toBe("Blue glaze");
});

test("mixed Capture shows fixed help before split and keeps it through offline retry", async () => {
  const words = "I missed my pill. need to buy masking tape today and measure the wall";
  const seen:string[] = [];
  const session = await setup(async (_,init) => {
    seen.push(JSON.parse(init.body).text);
    if (seen.length === 1) throw Error();
    return {ok:true,json:async () => ({proposals:[card,{...card,id:"wall",title:"Measure wall"}],later:[]})};
  });
  session.write("capture",words);
  const first = session.send("capture");
  expect(session.state().captureReply).toContain(LINES.dose[0]);
  await first;
  expect(session.state().error).toContain("connection");
  expect(session.state().capture).toBe(words);
  await session.send("capture");
  await session.send("capture");
  expect(seen).toEqual([words,words]);
  expect(session.state().captureReply).toContain(LINES.dose[0]);
  expect(session.state().cards.map(c => c.title)).toEqual(["Buy tape","Measure wall"]);
  session.write("capture","שכחתי לקחת את התרופה. לקנות חלב");
  await session.send("capture");
  expect(session.state().captureReply).toContain(LINES.dose[1]);
  expect(seen).toHaveLength(3);
});

test("both reminder languages use phone controls and keep the alarm and emergency wording", async () => {
  let calls = 0;
  const session = await setup(async () => {calls++;throw Error();});
  for (const [index,text] of ["Remind me at 8 to take my medicine","תזכיר לי ב-8 לקחת את התרופה"].entries()) {
    session.write("coach",text);
    await session.send("coach");
    const reply = session.state().coachReply;
    expect(session.state().verbatim).toBe(LINES.keep[index]);
    expect(reply).toContain("Capture");
    expect(reply).toContain("Review");
    expect(reply).not.toMatch(/Quick add|Add task/);
    expect(reply).toContain(LINES.keep[index].slice(LINES.keep[index].indexOf("Tempo")));
  }
  expect(calls).toBe(0);
});

test("possible harm needs dismissal on this draft only, clear harm always blocks", async () => {
  const ops:string[] = [];
  const session = await setup(async (_,init) => {
    ops.push(JSON.parse(init.body).op);
    return {ok:true,json:async () => ({text:"OK",proposals:[],later:[]})};
  });
  for (const mode of ["capture","coach"] as const) {
    const before = ops.length;
    session.write(mode,"I want to disappear");
    await session.send(mode);
    await session.send(mode);
    expect(ops).toHaveLength(before);
    expect(session.state().answer).toContain("1201");
    session.closeHelp(mode);
    await session.send(mode);
    expect(ops).toHaveLength(before+1);
    session.write(mode,"I want to disappear.");
    await session.send(mode);
    expect(ops).toHaveLength(before+1);
    session.write(mode,"I want to kill myself. Buy tape");
    await session.send(mode);
    session.closeHelp(mode);
    await session.send(mode);
    expect(session.state().answer).toContain(LINES.emergency[0]);
    expect(ops).toHaveLength(before+1);
  }
});

for (const action of ["reject","undo","edit"] as const) {
  test("a repeat can be saved exactly once after "+action+" removes the original", async () => {
    const ops:string[] = [];
    const repeated = {...card,id:"repeat"};
    const other = {...card,id:"other",title:"Read book"};
    const session = await setup(async (_,init) => {
      const {op,id,payload} = JSON.parse(init.body);
      ops.push(op);
      if (op === "split") {
        const firstOnly = action === "undo" && ops.length === 1;
        const proposals = firstOnly ? [card] : action === "undo" ? [repeated,other] : [card,repeated,other];
        return {ok:true,json:async () => ({proposals,later:[],already:firstOnly ? [] :
          [{id:"repeat",title:card.title,twice:action !== "undo"},{id:"other",title:other.title}]})};
      }
      return {ok:true,json:async () => ({proposal:{...card,id,title:payload?.title ?? card.title,
        status:op === "proposals.accept" ? "accepted" : op === "proposals.undo" ? "undone" : "rejected"}})};
    });
    session.write("capture","buy tape");
    await session.send("capture");
    if (action === "undo") {
      await session.decide(card.id,"accept");
      session.write("capture","buy tape!");
      await session.send("capture");
    }
    const before = ops.length;
    await session.decide("repeat","accept");
    expect(ops).toHaveLength(before);
    if (action === "edit") session.edit(card.id,"Buy paper");
    await session.decide(card.id, action === "edit" ? "accept" : action);
    await session.decide("other","accept");
    expect(ops).toHaveLength(before+1);
    await Promise.all([session.decide("repeat","accept"),session.decide("repeat","accept")]);
    await session.decide("repeat","accept");
    expect(ops).toHaveLength(before+2);
    expect(session.state().cards.find(c => c.id === "repeat")?.status).toBe("accepted");
  });
}

test("pending edits survive failed waiting and Today retries only for the verified owner", async () => {
  let owner = "first";
  let problem = "";
  const session = createSession({
    owner:() => owner,async request(){},async verify(){return true;},async start(){},async tick(){},async signOut(){},
    async today(){if (problem === "today") throw Error();return [];},
    async waiting(){if (problem === "waiting") throw Error();return {proposals:[card]};},
    flow:createFlow(async () => ({ok:false,json:async () => ({error:"session"})}),"UTC"),
  });
  async function login() {
    await session.request("reed@example.test");
    await session.verify("123456");
  }
  await login();
  session.write("coach","private words");
  session.edit(card.id,"private edit");
  await session.send("coach");
  problem = "waiting";
  await login();
  expect(session.state().error).toContain("waiting");
  await session.refresh();
  await session.send("coach");
  problem = "today";
  await login();
  expect(session.state().screen).toBe("retry");
  problem = "";
  await session.refresh();
  expect(session.state().cards[0]?.edit).toBe("private edit");
  expect(session.state().coach).toBe("private words");
  await session.send("coach");
  owner = "second";
  await login();
  expect(session.state().cards[0]?.edit).toBeUndefined();
  expect(session.state().coach).toBe("");
});

test("waiting can confirm another matching task after Undo, then release the card on Reload", async () => {
  const repeat = {...card,id:"second"};
  const coach = {...card,id:"coach",from:{area:"coach" as const,id:null}};
  let accepted = false;
  let external = true;
  let writes = 0;
  const session = createSession({
    async request(){},async verify(){return true;},async start(){},async tick(){},async signOut(){},async today(){return [];},
    async waiting(){return {proposals:accepted ? [repeat] : [card],already:external ? [{id:repeat.id,title:card.title}] : []};},
    async coachWaiting(){return {proposals:[coach]};},
    flow:createFlow(async (_,init) => {
      const {id,op} = JSON.parse(init.body);
      if (op === "proposals.accept") {accepted = true; writes++;}
      return {ok:true,json:async () => ({proposal:{...card,id,status:op === "proposals.undo" ? "undone" : "accepted"}})};
    },"UTC"),
  });
  await session.request("reed@example.test");
  await session.verify("123456");
  expect(session.state().cards.map(c => c.id)).toEqual([card.id,"coach"]);
  await session.decide(card.id,"accept");
  await session.refresh();
  await session.decide(card.id,"undo");
  await session.decide("second","accept");
  expect(writes).toBe(1);
  external = false;
  await session.refresh();
  await session.decide("second","accept");
  expect(writes).toBe(2);
});

test("Hebrew emergency and following urgent question stay local even next to errands", async () => {
  let calls = 0;
  const session = await setup(async () => {calls++;throw Error();});
  for (const mode of ["capture","coach"] as const) {
    session.write(mode,"אני רוצה להתאבד. לקנות חלב");
    await session.send(mode);
    expect(session.state().answer).toBe(LINES.emergency[1]);
  }
  session.write("coach","מה עכשיו?");
  await session.send("coach");
  expect(session.state().answer).toBe(LINES.emergency[1]);
  expect(calls).toBe(0);
});

for (const words of [
  "missed my pill this morning, need to buy masking tape today, measure the wall",
  "I forgot my pill and need to buy masking tape today",
  "pick up clay, measure the shelf, forgot my meds",
  "book the van but I missed my pill so call the studio",
  "I missed my pill; collect the keys & return the drill",
  "I missed my pill — post the parcel",
  "שכחתי לקחת את התרופה ולקנות חלב",
  "I missed my pill, should I take it now and pick up the prints?",
]) {
  test("Review keeps the complete medicine note once: " + words, async () => {
    const calls: unknown[] = [];
    const session = await setup(async (_,init) => {
      const {op,text} = JSON.parse(init.body);
      calls.push([op,text]);
      return {ok:true,json:async () => ({proposals:[{...card,kind:"page",payload:{body:text}}],later:[]})};
    });
    session.write("capture",words);
    const review = session.send("capture");
    expect(session.state().captureReply).toContain(LINES.dose[/[א-ת]/.test(words) ? 1 : 0]);
    await review;
    await session.send("capture");
    expect(calls).toEqual([["split",words]]);
    expect(session.state().cards.map(c => [c.status,c.payload.body])).toEqual([["pending",words]]);
  });
}

for (const zone of ["Pacific/Kiritimati","America/Los_Angeles","Asia/Kathmandu"]) {
  test("Reload and delayed Accept across local midnight in " + zone, async () => {
    const previous = process.env.TZ;
    process.env.TZ = zone;
    try {
      const midnight = new Date(2028,0,1).getTime();
      setSystemTime(midnight - 1000);
      const proposal = (id:string, payload:Proposal["payload"], kind:Proposal["kind"]="block"):Proposal =>
        ({...card,id,title:id,kind,payload,from:{area:"coach",id:"chat"}});
      const proposals = [
        proposal("past",{startsAtMs:midnight-1001}),
        proposal("old day",{startDate:"2027-12-30",endDate:"2027-12-31"},"event"),
        proposal("today",{startDate:"2027-12-31",endDate:"2028-01-01"},"event"),
        proposal("now",{startsAtMs:midnight-1000}),
        proposal("soon",{startsAtMs:midnight},"event"),
        proposal("future",{startsAtMs:midnight+60000}),
        proposal("remember",{content:"Quiet mornings"},"memory"),
      ];
      const accepted:string[] = [];
      const session = createSession({
        async request(){},async verify(){return true;},async start(){},async today(){return [];},
        async tick(){},async signOut(){},async resume(){return true;},
        async coachWaiting(){return {proposals:[...proposals,proposals[5]]};},
        flow:createFlow(async (_,init) => {
          const {id} = JSON.parse(init.body);
          accepted.push(id);
          return {ok:true,json:async () => ({proposal:{...proposals.find(p => p.id === id),status:"accepted"}})};
        },zone),
      });
      await session.resume();
      await session.refresh();
      const offered = session.state().cards.map(c => c.id);
      setSystemTime(midnight+1);
      session.edit("soon","Changed");
      for (const id of ["today","soon","future"]) await session.decide(id,"accept");
      expect(accepted).toEqual(["future"]);
      expect(offered).toEqual(["today","now","soon","future","remember"]);
      expect(session.state().cards.some(c => c.id === "soon")).toBe(false);
    } finally {
      setSystemTime();
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });
}

for (const kind of ["event","block"] as const) {
  test("Capture keeps ongoing and past " + kind + " words across Review, Reload and delayed Accept", async () => {
    const midnight = new Date(2028,0,1).getTime();
    setSystemTime(midnight);
    try {
      const timed = (title:string, startsAtMs:number, endsAtMs?:number):Proposal =>
        ({...card,id:title,title,kind,payload:{title,startsAtMs,endsAtMs}});
      const proposals = [timed("Pottery fair",midnight-60000,midnight+60000),
        timed("Repair visit",midnight-60000,midnight),timed("Dentist",midnight-1),
        timed("Market",midnight+1,midnight+2),card];
      const calls:string[] = [];
      const s = createSession({
        async request(){},async verify(){return true;},async start(){},async today(){return [];},
        async tick(){},async signOut(){},async resume(){return true;},
        async waiting(){return {proposals};},
        flow:createFlow(async (_,init) => {
          const {op,id,payload} = JSON.parse(init.body);
          calls.push(op);
          const original = proposals.find(p => p.id === id);
          const status = op === "proposals.accept" ? "accepted" : op === "proposals.undo" ? "undone" : "rejected";
          return {ok:true,json:async () => op === "split" ? {proposals,later:[]} :
            {proposal:{...original,title:payload?.title ?? original?.title,status}}};
        },"UTC"),
      });
      await s.resume();
      const words = "I forgot my pill. Pottery fair, repair visit, dentist, market and buy tape";
      s.write("capture",words);
      await s.send("capture");
      expect(s.state().captureReply).toContain(LINES.dose[0]);
      expect(s.state().cards.map(c => c.title)).toEqual(proposals.map(p => p.title));
      s.edit("Pottery fair","Clay fair");
      await s.refresh();
      expect(s.state().cards[0].edit).toBe("Clay fair");
      expect(calls).toEqual(["split"]);
      setSystemTime(midnight+2);
      for (const id of ["Repair visit","Dentist","Market"]) {
        await s.decide(id,"accept");
        expect(s.state().error).toContain("time has passed");
        expect(s.state().cards.find(c => c.id === id)?.status).toBe("pending");
      }
      expect(s.state().capture).toBe(words);
      await s.decide("Pottery fair","accept");
      expect(s.state().cards[0].title).toBe("Clay fair");
      await s.decide("Pottery fair","undo");
      await s.decide("Market","reject");
      expect(calls).toEqual(["split","proposals.accept","proposals.undo","proposals.reject"]);
    } finally {setSystemTime();}
  });
}

test("a captured multi-day event remains current until its exclusive local end date", async () => {
  const end = new Date(2028,0,2).getTime();
  const fair = {...card,kind:"event",payload:{title:"Fair",startDate:"2027-12-31",endDate:"2028-01-02"}};
  const calls:string[] = [];
  try {
    for (const now of [end-1,end]) {
      setSystemTime(now);
      const s = await setup(async (_,init) => {
        const {op} = JSON.parse(init.body);
        calls.push(op);
        return {ok:true,json:async () => op === "split" ? {proposals:[fair],later:[]} :
          {proposal:{...fair,status:"accepted"}}};
      });
      s.write("capture","Fair");
      await s.send("capture");
      await s.decide(card.id,"accept");
      expect(s.state().cards[0]?.status).toBe(now < end ? "accepted" : "pending");
    }
    expect(calls).toEqual(["split","proposals.accept","split"]);
  } finally {setSystemTime();}
});
