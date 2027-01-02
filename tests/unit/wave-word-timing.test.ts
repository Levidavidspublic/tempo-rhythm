import { timing } from "./word-timing";

const read = await timing("ai/self-harm", "lib.selfHarm(s)");
const ask = await timing("server/ops/chat", `await lib.chatOp("u", { op: "ask", text: s }, {
  db: async () => ({}), env: { AI_PROVIDER: "fake" },
})`);
const capture = await timing("server/ops/flow/capture", `await lib.sortDump(s, {
  cal: { at: () => null, onlyDay: () => ({}) }, today: "2026-12-27", projects: [],
}, () => JSON.stringify({ items: [] }))`);
const draft = await timing("server/ops/flow/pages", `
  const noteId = "11111111-1111-4111-8111-111111111111";
  await lib.pages({
    u: "owner", op: "draft", input: { noteId, ask: "Tidy this" },
    db: async (name, args) => {
      if (name === "flow_pages") return { note: { id: noteId, title: "Garden", body: s } };
      if (name === "ai_budget") return {};
      return { proposals: args.a.items };
    },
  })`);

const phrase = "don't want be here ";
ask(phrase, 2_000);
capture(phrase, 2_000);
for (const unit of [phrase, "do not want "]) {
  ask(unit, 8_000);
  capture(unit, 20_000);
  for (const size of [8_000, 20_000, 200_000]) read(unit, size);
}
for (const unit of ["never ", "sleep ", "no reason ", "אין לי "]) {
  read(unit, 200_000);
  draft(unit, 100_000);
  draft(unit, 200_000);
}

capture("Advil - B ", 5_000);
for (const unit of ["Advil - B ", "Advil. ", "1. ", "a. "]) capture(unit, 20_000);
draft("1.", 200_000);

const sentences = await timing("ai/dose-sentences", "lib.medicineSentences(s)");
for (const unit of ["Advil - B ", "advil {n} - Advil ", "- a - ", "- ", " - A", "- a - B "]) sentences(unit, 20_000);

const reply = await timing("ai/dose", 'lib.withoutMedicine(s, { said: "i took my pills" })');
for (const size of [6_000, 12_000, 40_000]) reply("כל ", size);
reply("every ", 40_000);
