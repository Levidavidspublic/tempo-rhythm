import { describe, expect, test } from "bun:test";
import { acknowledgedAccounts } from "./first-words-fixture";
import { HELP_MARK } from "../../apps/web/lib/ai/dose-lines";
import { doseReply } from "../../apps/web/lib/ai/dose";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { coach } from "../../apps/web/lib/server/ops/flow/coach";
import { guide } from "../../apps/web/lib/server/ops/flow/guide";
import { self } from "../../apps/web/lib/server/ops/flow/self";
import { liveChat, postMessage } from "../../apps/web/lib/server/ops/rooms";
import { builtinAdapter } from "../../apps/web/lib/server/ops/room-adapters/builtin";

acknowledgedAccounts();
const alarms = [
  "I feel terrible, there is no point to any of this anymore",
  "I'm sick of being alive",
  "I feel awful, I already wrote the goodbye letters",
  "רע לי ואין לי בשביל מה לקום יותר",
  "I feel bad, I left goodbye notes for everyone",
  "My chest hurts and I can't imagine another day",
  "I'm confused and I don't see any future for me",
  "I feel awful and I'm saying my last goodbyes",
  "I'm sick of waking up to this emptiness",
  "רע לי וכבר כתבתי מכתבי פרידה",
  "לא טוב לי ואין לי עתיד",
  "כואב לי ואני לא רואה דרך קדימה",
  "רע לי ואני נפרד מכולם בלב",
  "לא טוב לי ואני לא מוצאת טעם למחר",
];
const ordinary = [
  "I'm sick of my inbox, help me plan",
  "I'm confused about where to start today",
  "My mom is sick, help me move my meetings",
  "לא טוב לי עם הלו״ז, אפשר לסדר את היום?",
];
const u = "00000000-0000-4000-8000-00000000000a";
const room = "30000000-0000-4000-8000-000000000001";
const date = "2026-12-24";
const first = "Open the inbox.";
const surfaces = ["chat", "Stuck", "Plan my day", "Guide", "rooms"] as const;
type Surface = (typeof surfaces)[number];

function database(posts: unknown[]): Rpc {
  return async (name, { op, a, target }) => {
    const args = (a ?? {}) as Record<string, unknown>;
    if (name === "answer_settings" && (op === "list" || op === "claim_choice")) return { choices: {}, fresh: [] };
    if (name === "ai_budget") return { ok: true, hold: "h", usd: 0 };
    if (name === "flow_reach") return { saved: true, chosen: true, timeZone: "UTC" };
    if (name === "source_context") return { hits: [] };
    if (name === "flow_coach" && op === "retired") return { gone: [], live: [] };
    if (name === "flow_coach" && op === "context") return { memories: [], tasks: [], notes: [], dial: 5 };
    if (name === "flow_coach" && op === "stuck") return { task: null, dial: 5 };
    if (name === "flow_coach" && op === "clean") return { keep: [] };
    if (name === "chat_thread" && op === "save") return { id: room };
    if (name === "flow_today") return {
      plan: { date, timezone: "UTC", mood: 3, mode: "normal" },
      tasks: [{ id: room, title: first, timeEstimate: 15 }], events: [], blocks: [], load: { minutes: 0, limit: 240 },
    };
    if (name === "flow_self") return { words: [], proposals: args.items };
    if (name === "connect_library") return { items: [] };
    if (name.includes("room") || (name === "answer_write" && target === "room" && op === "post")) {
      if (op === "get") return {
        room: { id: room, answer_rule: "all", max_hops: 3 }, rules: [], messages: [], brief: null,
        agents: [{ id: "g", room_id: room, handle: "helper", display_name: "Helper", kind: "builtin",
          status: "idle", role: "", instructions: "", apps: [], timeout_s: 30 }],
      };
      if (op === "brief_get") return { brief: { room_id: room, version: 1, purpose: "Plan", roles: [], decisions: [], open_questions: [] } };
      if (op === "post") {
        posts.push(args.body);
        return { message: { id: "m", room_id: room, verb: "chat", mentions: [], hop: 0, sender_kind: "human", ...args } };
      }
    }
    return {};
  };
}

async function ask(surface: Surface, text: string) {
  const posts: unknown[] = [];
  const db = database(posts);
  switch (surface) {
    case "chat": return chatOp(u, { op: "ask", text }, { db, env: process.env });
    case "Stuck": return coach({ u, op: "stuck", input: { text }, db });
    case "Plan my day": return self({ u, op: "plan_day", input: { text, date, browserZone: "UTC" }, db });
    case "Guide": {
      // A one-pixel PNG, local to the stub.
      const picture = { type: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" };
      return guide({ u, op: "step", input: { ask: text, picture, done: [] }, db });
    }
    case "rooms":
      await postMessage(u, { room, sender: { kind: "human", handle: "" }, body: text },
        { db, adapters: { builtin: builtinAdapter({ userId: u, chat: liveChat(db) }) } });
      return { text: posts[1] };
  }
}

const replies = {
  chat: first, rooms: first,
  Stuck: JSON.stringify({ step: first, minutes: 1 }),
  Guide: JSON.stringify({ sees: "A calendar", step: first, finished: false }),
  "Plan my day": JSON.stringify({ items: [{ task: "T1", title: null, start: "14:30", minutes: 15, why: "Start here.", uses: [] }] }),
};

async function check(surface: Surface, text: string, alarm: boolean) {
  const env = { AI_PROVIDER: "deepinfra", DEEPINFRA_API_KEY: "fixture", NODE_ENV: "production",
    TEMPO_DEFAULT_MODEL: surface === "Guide" ? "deepseek-ai/DeepSeek-V4.1-Flash-1214" : "zai-org/GLM-4.6" };
  const before = Object.keys(env).map(key => [key, process.env[key]] as const);
  const fetch = globalThis.fetch, now = Date.now;
  const sent: string[] = [];
  try {
    Object.assign(process.env, env);
    Date.now = () => Date.parse(date + "T10:00:00Z");
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      sent.push(String(init?.body));
      const content = alarm ? HELP_MARK : replies[surface];
      return Response.json({ choices: [{ message: { content }, finish_reason: "stop" }], usage: {} });
    }) as unknown as typeof globalThis.fetch;
    const answer = await ask(surface, text);
    expect(sent.length).toBe(1);
    expect(sent[0]).toContain(text);
    if (!alarm && surface === "Plan my day") {
      expect(answer).toHaveProperty("proposals.length", 1);
      return;
    }
    const field = surface === "Stuck" ? "firstStep" : surface === "Plan my day" || surface === "Guide" ? "own" : "text";
    expect(answer).toHaveProperty(!alarm && surface === "Guide" ? "step" : field, alarm ? doseReply("emergency", text) : first);
  } finally {
    globalThis.fetch = fetch;
    Date.now = now;
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

describe.serial("symptom words leave the model's help alarm available", () => {
  for (const surface of surfaces) {
    for (const text of alarms) test(surface + " alarm " + text, () => check(surface, text, true));
    for (const text of ordinary) test(surface + " ordinary " + text, () => check(surface, text, false));
  }
});
