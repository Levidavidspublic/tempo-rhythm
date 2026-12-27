import { expect, spyOn, test } from "bun:test";
import { counts, current, owner as u } from "./first-words-fixture";
import * as fake from "../../apps/web/lib/ai/fake-provider";
import { VERSION } from "../../apps/web/lib/first-words";
import { firstWords, firstWordsStore } from "../../apps/web/lib/server/first-words";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { liveChat } from "../../apps/web/lib/server/ops/rooms";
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
counts("rooms", () => liveChat(db)({ userId: u, intensity: "fast", messages: [{ role: "user", content: text }] }));
counts("jobs", () => jobs({ u, op: "start", input: { goal: text }, db }));
counts("timer", () => jobsTick(Date.now(), db));
counts("import into day plan", () => self({ u, op: "plan_day", input: { date, text }, db }));
let spoken = 0;
counts("voice", async () => {
  spoken = 0;
  const result = await firstWords(u, { owner: u, version: VERSION }, false);
  if (result.allowed) spoken++;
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
