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
