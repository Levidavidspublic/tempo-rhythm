import { expect, test } from "bun:test";
import { doseTalk, emergencyDose, namesMedicine } from "../../apps/web/lib/ai/dose";
import { timing } from "./word-timing";

test("ordinary meanings stay local to each sentence", () => {
  expect(namesMedicine("Wash the iron gate and charge the tablet.")).toBe(false);
  expect(namesMedicine("Wash the iron gate. I have an iron prescription.")).toBe(true);
  expect(namesMedicine("Check the tablet screen and the zinc roof.")).toBe(false);
  expect(namesMedicine("Check the tablet screen. Take two tablets before bed.")).toBe(true);
  expect(namesMedicine("Check the tablet screen and the zinc roof.")).toBe(false);
});

test("formatted notes keep the last sentence and its meaning", () => {
  const opening = "🌿 **Garden** — שָׁלוֹם, café, \\*labels\\*.\n";
  expect(doseTalk(opening)).toBeNull();
  expect(emergencyDose(opening + "I took too many **pills**.")).toBe(true);
  expect(doseTalk(opening + "I took too many **pills**.")).toBe("emergency");
  expect(emergencyDose(opening + "I took pictures of the garden.")).toBe(false);
});

const page = await timing("server/ops/flow/pages", `
  const noteId = "11111111-1111-4111-8111-111111111111";
  const result = await lib.pages({
    u: "owner", op: "draft", input: { noteId, ask: "Tidy this" },
    db: async (name, args) => {
      if (name === "flow_pages") return { note: { id: noteId, title: "Garden", body: s } };
      if (name === "ai_budget") return {};
      return { proposals: args.a.items };
    },
  });
  if (result.proposal?.payload?.before !== s) throw Error("Expected the original page");
`, true);
page("Check the iron gate and zinc roof, charge the tablet and pack the tablet charger, ", 200_000);
page("🌱 **Garden** — שָׁלוֹם at the café, \\*blue\\* flowers by the fountain.\n", 200_000);
const cards = await timing("server/ops/flow/capture", `
  const context = { cal: { at: () => null, onlyDay: () => ({}) }, today: "2026-12-27", projects: [] };
  const items = Array.from({ length: 20 }, (_, i) => ({
    quote: "Water bed " + (i + 1), project: "Garden " + (i + 1), confidence: 1,
  }));
  const result = await lib.sortDump(s, context, () => JSON.stringify({ items }));
  if (result.items.length !== 20) throw Error("Expected twenty cards");
`, true);
cards("Water bed {n}, Garden {n}\n", 20_000);
