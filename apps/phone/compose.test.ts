import { expect, test } from "bun:test";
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
