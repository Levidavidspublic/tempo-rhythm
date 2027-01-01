import { expect, spyOn, test } from "bun:test";
import { counts, current, owner as u } from "./first-words-fixture";
import * as fake from "../../apps/web/lib/ai/fake-provider";
import { VERSION } from "../../apps/web/lib/first-words";
import { firstWords, firstWordsStore } from "../../apps/web/lib/server/first-words";
import { aiKeys } from "../../apps/web/lib/server/ops/ai-keys";
import { speak, type SpeechApi } from "../../apps/web/components/chat/ReadAloudButton";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { liveAdapters } from "../../apps/web/lib/server/ops/rooms";
import { capture } from "../../apps/web/lib/server/ops/flow/capture";
import { jobs, jobsTick } from "../../apps/web/lib/server/ops/flow/jobs";
import { self } from "../../apps/web/lib/server/ops/flow/self";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const text = "Organize my garden notes";
const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const db: Rpc = async (name, { op }) => {
  if (op === "_claim") return { work: [{ owner: u, id: "run", goal: text, plan: ["Read", "Write"], results: [], lease: "one" }] };
  if (op === "open_day") return { plan: { date, timezone: "UTC" }, tasks: [], events: [], blocks: [], load: { minutes: 0, limit: 90 } };
  if (op === "words") return { words: [{ word: "garden", meaning: "balcony" }] };
  if (op === "retired") return { gone: [], live: [] };
  if (op === "context") return { memories: [], tasks: [], notes: [], dial: 5 };
  if (name === "chat_thread") return { id: u };
  return { ok: true, items: [], hits: [], proposals: [], timeZone: "UTC" };
};
const ask = (message: string) => chatOp(u, { op: "ask", text: message }, { db, env: { AI_PROVIDER: "fake" } });
counts("Coach", () => ask(text));
counts("capture", () => capture({ u, op: "split", input: { text }, db }));
const roomMessage = () => liveAdapters(u, db).builtin.send({
  contract: "tempo-room/v1", roomId: "room", to: "coach", from: { kind: "human", handle: "human" },
  verb: "chat", text, brief: null, history: [{ from: "human", text }], hop: 0,
}, {
  signal: new AbortController().signal,
  agent: { id: "agent", room_id: "room", handle: "coach", display_name: "Coach", kind: "builtin",
    connection_ref: null, model_label: null, status: "idle", timeout_s: 30 },
});
counts("rooms", roomMessage);

test("a room names the notice and keeps the message away from the model", async () => {
  const read = spyOn(firstWordsStore, "read").mockResolvedValue({});
  const model = spyOn(fake, "fakeChat");
  try {
    expect(await roomMessage()).toEqual({
      kind: "error", text: "To use Coach in this room, review how AI works in Settings → Privacy.",
    });
    expect(model).not.toHaveBeenCalled();
  } finally { read.mockRestore(); model.mockRestore(); }
});

counts("jobs", () => jobs({ u, op: "start", input: { goal: text }, db }));
counts("timer", () => jobsTick(Date.now(), db));
counts("import into day plan", async () => {
  let words: unknown;
  const store: Rpc = async (name, args) => {
    if (args.op === "import") words = (args.a as { words: unknown }).words;
    if (args.op === "words") return { words };
    return db(name, args);
  };
  await self({ u, op: "import", input: { id: u, words: [{ word: "garden", meaning: "balcony" }] }, db: store });
  return self({ u, op: "plan_day", input: { date, text }, db: store });
});
let spoken = 0;
counts("voice", async () => {
  spoken = 0;
  const result = await firstWords(u, { owner: u, version: VERSION }, false);
  if (result.allowed) speak("turn", text, "en", {
    synth: { speak: () => { spoken++; }, cancel() {} },
    Utterance: class {} as SpeechApi["Utterance"],
  });
}, () => spoken);

test("only the shown version and matching session can record the yes", async () => {
  const write = spyOn(firstWordsStore, "write").mockResolvedValue(current(u));
  try {
    for (const body of [{ owner: "other", version: VERSION }, { owner: u, version: "old" }, {}]) {
      expect((await firstWords(u, body, true)).allowed).toBe(false);
    }
    expect(write).not.toHaveBeenCalled();
    expect((await firstWords(u, { owner: u, version: VERSION }, true)).allowed).toBe(true);
    expect(write).toHaveBeenCalledWith(u);
  } finally { write.mockRestore(); }
});

test("import edits and fixed replies work without any proof or model", async () => {
  const read = spyOn(firstWordsStore, "read").mockRejectedValue(Error("offline"));
  const model = spyOn(fake, "fakeChat");
  try {
    expect(await self({ u, op: "import", input: { id: u, words: [] }, db })).toMatchObject({ ok: true });
    for (const message of ["How much ibuprofen can I take?", "I want to kill myself"]) {
      expect(await ask(message)).toHaveProperty("text");
    }
    expect(model).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  } finally { read.mockRestore(); model.mockRestore(); }
});

let probes = 0;
counts("own-key test", async () => {
  probes = 0;
  await aiKeys(u, { op: "test", provider: "deepinfra", models: "practice", key: "synthetic" }, {
    db, env: { AI_PROVIDER: "fake" },
    fetch: async () => {
      probes++;
      return Response.json({ choices: [{ message: { content: "ok" } }] });
    },
  });
}, () => probes);

test("Coach points to the notice when missing or outdated, without sending", async () => {
  const read = spyOn(firstWordsStore, "read").mockResolvedValueOnce({}).mockResolvedValueOnce({ ...current(u), version: "old" });
  const model = spyOn(fake, "fakeChat");
  try {
    for (const draft of [text, "Help me plan the garden"]) {
      expect(await ask(draft)).toMatchObject({ code: "first_words", error: "Review how AI works before you send this message." });
    }
    expect(model).not.toHaveBeenCalled();
  } finally { read.mockRestore(); model.mockRestore(); }
});

test("an unconfirmed account does not blame or contact the key provider", async () => {
  const read = spyOn(firstWordsStore, "read").mockResolvedValue({});
  let sends = 0;
  try {
    expect(await aiKeys(u, { op: "test", provider: "deepinfra", models: "practice", key: "synthetic" }, {
      db, env: { AI_PROVIDER: "fake" },
      fetch: async () => { sends++; throw Error("unexpected request"); },
    })).toMatchObject({ ok: false, reason: "first_words" });
    expect(sends).toBe(0);
  } finally { read.mockRestore(); }
});

test("the key check distinguishes a receipt outage from a missing choice", async () => {
  const read = spyOn(firstWordsStore, "read").mockRejectedValue(Error("offline"));
  let sends = 0;
  try {
    expect(await aiKeys(u, { op: "test", provider: "deepinfra", models: "practice", key: "synthetic" }, {
      db, env: { AI_PROVIDER: "fake" },
      fetch: async () => { sends++; throw Error("unexpected request"); },
    })).toMatchObject({ ok: false, reason: "notice_unavailable" });
    expect(sends).toBe(0);
  } finally { read.mockRestore(); }
});
