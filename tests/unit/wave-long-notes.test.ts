import { expect, test } from "bun:test";
import { namesMedicine } from "../../apps/web/lib/ai/dose";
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


const continued = await timing("server/ops/chat", `
  const history = Array.from({ length: 20 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user", content: "Garden plot " + (i + 1),
  }));
  await lib.chatOp("u", { op: "ask", text: s, history }, { db: async () => ({}), env: { AI_PROVIDER: "fake" } })
`, true, " with history");

const counts = "3,16,24,7,5,21,34,13,9,10,6,";
const heading = "ספירת שתילים: ";
chat(counts, 8_000, heading);
continued(counts, 8_000, heading);
capture(counts, 20_000, heading);
page(counts, 200_000, heading);

test("quantities at the end of a chart keep the original units", () => {
  const chart = heading + counts.repeat(200);
  expect(namesMedicine(chart + "5.25 מ״ג")).toBe(true);
  expect(namesMedicine(chart + "2/3-מקג")).toBe(true);
  expect(namesMedicine(chart + "רבע מג")).toBe(true);
  expect(namesMedicine(chart + "3 מטר")).toBe(false);
});
