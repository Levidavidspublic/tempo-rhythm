import { expect, spyOn, test } from "bun:test";
import * as fake from "../../apps/web/lib/ai/fake-provider";
import { fold, retiredWordings, tellsRetired } from "../../apps/web/lib/ai/retired-guard";
import { onTextLimit, textAllowance } from "../../apps/web/lib/ai/text-normalization";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { chatOp, MAX_CHARS, MAX_TURNS, parseHistory } from "../../apps/web/lib/server/ops/chat";

test("memory comparison composes accents but preserves compatibility spellings", () => {
  const cafe = "Cafe\u0301, שָׁלוֹם 🌻";
  expect(fold(cafe)).toBe("café, שָׁלוֹם 🌻");
  expect(fold("oﬃce")).not.toBe(fold("office"));
  expect(tellsRetired("Garden >>> café", ["garden café"])).toBe(true);
  expect(retiredWordings({ gone: [{ said: cafe }], live: ["Café, שָׁלוֹם 🌻"] })).toEqual([]);
});

test("a full history keeps every turn and its original spelling", () => {
  const turns = Array.from({ length: MAX_TURNS }, (_, i) => ({
    role: i % 2 ? "user" : "assistant",
    content: ("שָׁלוֹם 🌱 Cafe\u0301, garden " + i).padEnd(MAX_CHARS, " "),
  }));
  expect(parseHistory([{ role: "user", content: "Earlier" }, ...turns])).toEqual(turns);
});

const ask = (text: string) => chatOp("owner", {
  op: "ask", text, history: [
    { role: "user", content: "Meet at the Cafe\u0301" },
    { role: "assistant", content: "The path is open" },
    { role: "user", content: "Green toolbox" },
  ],
}, {
  env: { AI_PROVIDER: "fake" },
  db: async (name, args) => {
    if (name === "flow_coach" && args.op === "clean") return { keep: [true, true, true] };
    if (name === "flow_coach" && args.op === "retired") return {
      gone: [{ said: "Meet at the Café", source: null }, { said: "Green toolbox", by: "new" }],
      live: ["Blue toolbox"],
    };
    return {};
  },
});

test("the current question survives and retired turns do not reach the provider", async () => {
  const model = spyOn(fake, "fakeChat");
  try {
    await ask("What is next in the garden?");
    expect(model.mock.calls.length).toBe(1);
    const turns = model.mock.calls[0][0].messages.map(m => m.content);
    expect(turns.at(-1)).toBe("What is next in the garden?");
    expect(turns).toContain("The path is open");
    expect(turns.join(" ").normalize("NFC")).not.toContain("Café");
    expect(turns.join(" ")).not.toContain("Green toolbox");
    expect(await ask("I took too many pills.")).toMatchObject({ text: LINES.emergency[0] });
    expect(model.mock.calls.length).toBe(1);
  } finally {
    model.mockRestore();
  }
});

test("an allowance includes composed text and stays local to one request", () => {
  const count = textAllowance(6);
  count("oﬃ");
  count("ab");
  expect(onTextLimit(() => { count("c"); return true; }, false)).toBe(false);
  expect(() => textAllowance(6)("office")).not.toThrow();
});

test("a full chat keeps its question and the normal reply", async () => {
  const turns = Array.from({ length: MAX_TURNS }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: ("Garden row " + i + " 🌿").padEnd(MAX_CHARS, " "),
  }));
  const db = async (name: string, args: Record<string, unknown>) => {
    if (name === "flow_coach" && args.op === "clean") return { keep: turns.map(() => true) };
    if (name === "flow_coach" && args.op === "retired") return { gone: [], live: [] };
    return {};
  };
  const model = spyOn(fake, "fakeChat");
  const text = "Which garden row comes next?";
  const send = (history: typeof turns) => chatOp("owner", { op: "ask", text, history }, { db, env: { AI_PROVIDER: "fake" } });
  try {
    const plain = await send([]);
    const full = await send(turns);
    expect("text" in full && full.text).toBe("text" in plain && plain.text);
    expect(model.mock.calls.length).toBe(2);
    const sent = model.mock.calls[1][0].messages.filter(m => m.role !== "system");
    expect(sent.map(m => m.content)).toEqual([...turns.map(m => m.content), text]);
  } finally {
    model.mockRestore();
  }
});

test("a saved transcript beyond the allowance keeps the new words and answers locally", async () => {
  const chatId = "11111111-1111-4111-8111-111111111111";
  const messages = Array.from({ length: MAX_TURNS }, (_, i) => ({
    id: String(i), role: i % 2 ? "assistant" : "user", created_at: i + 1,
    content: Array.from({ length: 400 }, (_, n) => "Journal " + i + ", plot " + n + " needs water before sunset.").join("\n"),
  }));
  const saved: unknown[] = [];
  const model = spyOn(fake, "fakeChat");
  const send = (text: string) => chatOp("owner", { op: "ask", chatId, text }, {
    env: { AI_PROVIDER: "fake" },
    db: async (name, args) => {
      if (name === "chat_thread" && args.op === "open") return { chat: { id: chatId, messages } };
      if (name === "chat_thread" && args.op === "save") {
        saved.push((args.a as { user: string }).user);
        return { id: chatId };
      }
      if (name === "flow_coach" && args.op === "clean") return { keep: messages.map(() => true) };
      if (name === "flow_coach" && args.op === "retired") return { gone: [], live: [] };
      return {};
    },
  });
  const garden = "Keep the green notebook.";
  const urgent = "I took too many pills.";
  const question = "I missed my dose.";
  try {
    const normal = await ask(question);
    model.mockClear();
    expect(await send(garden)).toMatchObject({ text: LINES.emergency[0], saved: true });
    expect(await send(urgent)).toMatchObject({ text: LINES.emergency[0], saved: true });
    expect(await send(question)).toMatchObject({ text: "text" in normal && normal.text, saved: true });
    expect(saved).toEqual([garden, urgent, question]);
    expect(model.mock.calls.length).toBe(0);
  } finally {
    model.mockRestore();
  }
});
