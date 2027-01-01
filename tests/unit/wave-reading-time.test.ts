import { expect, test } from "bun:test";
import { conversationRoute, selfHarm } from "../../apps/web/lib/ai/crisis";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { timing } from "./word-timing";

const chat = await timing("server/ops/chat", `
  await lib.chatOp("u", { op: "ask", text: s }, { db: async () => ({}), env: { AI_PROVIDER: "fake" } })
`, true);
const split = `
  const context = { cal: { at: () => null, onlyDay: () => ({}) }, today: "2026-12-27", projects: [] };
  await lib.sortDump(s, context, () => JSON.stringify({ items }))
`;
const capture = await timing("server/ops/flow/capture", "const items = [];" + split, true);
const page = await timing("server/ops/flow/pages", `
  const noteId = "11111111-1111-4111-8111-111111111111";
  await lib.pages({
    u: "owner", op: "draft", input: { noteId, ask: "Tidy this" },
    db: async (name, args) => {
      if (name === "flow_pages") return { note: { id: noteId, title: "Garden", body: s } };
      if (name === "ai_budget") return {};
      return { proposals: args.a.items };
    },
  });
`, true);

for (const unit of ["רצ", "can't go on in london ", "לא יכול לחיות בבוקר "]) {
  chat(unit, 8_000);
  capture(unit, 20_000);
  page(unit, 200_000);
}
for (const [prefix, unit] of [["advil ", "took extra "], ["advil ", "took "], ["כדור ", "צריך "]]) {
  chat(unit, 8_000, prefix);
  capture(unit, 20_000, prefix);
}
page("took ", 200_000, "advil ");
for (const unit of ["how ", "bring ", "and stick "]) chat(unit, 8_000, "advil ");
chat("extra ", 8_000, "advil took ");
chat("how many ", 8_000, "iron ");

for (const size of [2_000, 4_000, 8_000, 20_000]) capture("buy milk {n}\n", size, "Groceries\n");
capture("b\n", 20_000, "A\n");
for (const unit of ["A\n", "Advil\n", "Advil{n}\n", "7. a\n", "Advil. b - ", "Call the bank about bill {n}. ", "{n}. call the bank\n"]) {
  capture(unit, 20_000);
}
for (const unit of ["a. b. ", "a{n}. ", "א. ב. "]) {
  capture(unit, 20_000);
  page(unit, 200_000);
}
chat("a{n}. ", 8_000);
for (const unit of ["אני ", "A\n", "word ", "Sentence {n} is about the garden and the weather. ", "Water the plants on day {n}.\n"]) {
  page(unit, 200_000);
}

for (const count of [20, 50, 100, 400, 800, 2600]) {
  const read = await timing("server/ops/flow/capture",
    `const items = Array.from({ length: ${count} }, () => ({ quote: "a" }));` + split, true, ", " + count + " items");
  read("a b ", 20_000);
}

test("a phrase across the reading boundary keeps the same answer", () => {
  // Put the boundary inside the word, with another full window after it.
  const before = "🌱 " + "x".repeat(4096 - 3 - " She talks about sui".length);
  const after = " " + "x".repeat(4096);
  const message = before + " She talks about suicide" + after;
  expect(selfHarm(message)).toBe("clear");
  expect(conversationRoute(message, [])).toEqual({ own: LINES.emergency[0] });
  expect(selfHarm(before + " The battery is dead" + after)).toBeNull();
  expect(selfHarm("א".repeat(4092) + " להתאבד" + after)).toBe("clear");
  expect(conversationRoute("x".repeat(4088) + " My kid swallowed my pills" + after, [])).toEqual({ own: LINES.emergency[0] });
});

test("a window edge is not the start or end of a sentence", () => {
  expect(selfHarm("x".repeat(4095) + " kill me later")).toBe("maybe");
  expect(selfHarm("x".repeat(4096) + "kms")).toBeNull();
  expect(selfHarm("x".repeat(4095) + "🌱\nShe talks about suicide")).toBe("clear");
});
