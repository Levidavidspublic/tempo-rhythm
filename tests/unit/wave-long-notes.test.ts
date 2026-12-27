import { expect, test } from "bun:test";
import { namesMedicine } from "../../apps/web/lib/ai/dose";
import { selfHarm } from "../../apps/web/lib/ai/self-harm";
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
  const result = await lib.pages({
    u: "owner", op: "draft", input: { noteId, ask: "Tidy this" },
    db: async (name, args) => {
      if (name === "flow_pages") return { note: { id: noteId, title: "Garden", body: s } };
      if (name === "ai_budget") return {};
      return { proposals: args.a.items };
    },
  });
  if (result.proposal?.payload?.before !== s) throw Error("Expected a complete page draft");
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

page("iron the shirts, iron the trousers, iron the towels, ", 200_000);
page("charge the tablet and wipe the tablet screen, ", 200_000);
page("08:15, 09:20, 12:30, 14:45, 17:20, ", 200_000, "שעות רכבת: ");

const plants = ["mint", "basil", "tulips", "rosemary", "parsley", "chives", "sage", "thyme"];
const places = ["gate", "shed", "path", "pond", "wall", "well", "porch", "greenhouse"];
const jobs = ["check", "water", "move", "label", "photograph", "sketch", "trim", "count"];
const notes = ["after lunch", "before sunset", "on Saturday", "after the rain", "this morning"];
const journal = notes.flatMap(when => jobs.flatMap(job => places.flatMap(place => plants.map(plant =>
  "🌿 **Garden log** “Please " + job + " the " + plant + " near the " + place + " " + when + "” and bring a pencil for the drawing.\n"
)))).join("");
page(journal, 200_000);

page("אני אוסף מתנה קטנה, אח שלי ואני בוחרים צבע, אני אורז את הספר, ", 200_000);
page("אני מצייר, אח שלי כותב, אני קורא, אח שלי שר, ", 200_000, "מתנה לחג: ");

const columns = await timing("server/ops/flow/capture",
  'const items = [{ quote: "Buy seeds" }];' + split, true, " in columns");
columns(" ", 20_000, "Buy seeds, check tools" + " ".repeat(19_900) + "return the rake");
columns(",", 20_000, "Buy seeds, check tools" + ",".repeat(19_900) + "return the rake");

const excerpts = await timing("server/ops/flow/capture", `
  const quote = s.slice(0, 9600);
  const items = ["morning", "noon", "evening"].map(time => ({ quote: quote + time }));
  items.push({ quote });
` + split, true, " with excerpts");
excerpts("Check the blue pots and bring the garden tools to the shed. ", 20_000);
const longNotes = await timing("server/ops/flow/capture", `
  const items = [s, s.slice(0, -6) + "later."].map(quote => ({ kind: "note", quote }));
` + split, true, " with long notes");
longNotes(journal, 20_000);

test("references keep their distance in Unicode characters", () => {
  const opening = " walked past the old garden 🌱 ";
  const gap = opening + "along the path ".repeat(18);
  expect([...gap]).toHaveLength(300);
  expect(selfHarm("I" + gap + "death")).toBe("maybe");
  expect(selfHarm("I" + gap.replace("old", "wide") + "death")).toBeNull();
  const hebrewGap = gap.trimEnd() + "s";
  expect(selfHarm("אני" + hebrewGap + " מוות")).toBe("maybe");
  expect(selfHarm("אני" + hebrewGap.replace("old", "wide") + " מוות")).toBeNull();
});
