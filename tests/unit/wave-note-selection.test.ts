import { expect, test } from "bun:test";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { readSplit } from "../../apps/web/lib/server/ops/flow/capture";

const context = { cal: calendar("UTC"), today: "2026-12-27", projects: [] };
const rows = Array.from({ length: 21 }, (_, i) => ({
  quote: "Water bed " + (i + 1), project: "Garden " + (i + 1), confidence: 1,
}));
const text = rows.map(row => row.quote + ", " + row.project).join("\n");
const read = (items: unknown[], source = text, room = 20) =>
  readSplit(JSON.stringify({ items }), source, context, room);

test("twenty tasks can each name a different project", () => {
  const result = read(rows.slice(0, 20));
  expect(result.items.map(item => item.payload.projectName)).toEqual(rows.slice(0, 20).map(row => row.project));
  expect(result.later.join(" ")).toContain("Water bed 21");
});

test("unsure items count toward the twenty suggestions, and their words remain", () => {
  const result = read([{ ...rows[0], confidence: 0.2 }, ...rows.slice(1)]);
  expect(result.items).toHaveLength(19);
  expect(result.later.join(" ")).toContain("Water bed 1");
  expect(result.later.join(" ")).toContain("Garden 21");
  expect(read(rows, text, 30).items).toHaveLength(20);
});

test("alternate spacing shares places without merging repeated lines", () => {
  const items = [" Label pots", "Label\tpots ", "Label  pots"].map(quote => ({ quote, kind: "note" }));
  const note = "Label\t pots";
  expect(read(items, note).items.map(item => item.payload.body)).toEqual([note]);
  const twice = note + "\n" + note;
  expect(read(items, twice).later).toEqual([note]);
  const tasks = items.map(({ quote }) => ({ quote, title: "Label pots" }));
  expect(read(tasks, twice).items.map(item => item.title)).toEqual(["Label pots", "Label pots"]);
});

test("a long note keeps original offsets across punctuation and line breaks", () => {
  const note = Array.from({ length: 240 }, (_, i) => "🌱 Bed " + i + " —  label the “green” tray").join("\n");
  const quote = note.replace(/\s+/g, " ").replace(/[“”]/g, '"');
  const result = read([{ quote, kind: "note" }], "Supplies\n" + note + "\nFinish");
  expect(result.items[0].payload.body).toBe(note);
  expect(result.later).toEqual(["Supplies", "Finish"]);
});

test("a changed symbol in a task title keeps the original quote", () => {
  for (const [amount, changed] of [["€30", "$30"], ["30%", "30"], ["30", "£30"], ["-30", "30"]]) {
    const quote = "Pay Alice " + amount;
    const result = read([{ quote, title: "Pay Alice " + changed }], quote);
    expect(result.items[0].payload.description).toBe(quote);
  }
});

for (const [quote, title] of [
  ["Pay Alice $30 and Bob 40", "Pay Alice 30 and Bob $40"],
  ["-5 then 3", "5 then -3"],
  ["9–11", "9 11"],
  ["Please pay $30 and 30", "Pay 30 and $30"],
  ["Please -5", "5"],
]) {
  test("keep the sign with its amount in " + quote, () => {
    expect(read([{ quote, title }], quote).items[0].payload.description).toBe(quote);
  });
}

for (const detail of ["at 12:30", "on 2027-01-03", "for $30"]) {
  test("list lunch once " + detail, () => {
    const title = "Lunch with Dana";
    const quote = title + " " + detail;
    const result = read([{ quote, title, kind: "event", day: "tomorrow", start: "12:30" }], quote);
    expect(result.items.map(item => item.kind)).toEqual(["event"]);
    expect(result.later).toEqual([detail]);
  });
}

const event = (quote: string, title: string) =>
  read([{ quote, title, kind: "event", day: "tomorrow", start: "12:30" }], quote);

for (const [quote, title] of [
  ["12:30 lunch with Dana", "Lunch with Dana at 12:30"],
  ["Lunch with Dana at 12:30", "12:30 lunch with Dana at the cafe"],
  ["Dentist 15:30", "Dentist at 15:30"],
  ["Meeting 9–11", "Meeting 9-11"],
  ["Meeting 9-11", "Meeting 9—11"],
  ["Meeting 9−11", "Meeting 9–11"],
  ["$30 lunch", "Lunch for $30"],
  ["Dentist@3pm", "Dentist"],
  ["Dentist@3pm", "Dentist at 3pm"],
  ["Dentist:15:30", "15:30 Dentist"],
  ["15:30 | Dentist", "Dentist at 15:30"],
  ["15:30 @ Dentist", "Dentist at 15:30"],
  ["Dentist,15:30", "Dentist at 15:30"],
]) {
  test("list one event for " + quote + " titled " + title, () => {
    const result = event(quote, title);
    expect(result.items.map(item => item.kind)).toEqual(["event"]);
    expect(result.later).toEqual(title === "Dentist" ? ["@3pm"] : []);
  });
}

for (const [a, b] of [
  ["Pay Alice $30 and Bob 40", "Pay Alice 30 and Bob $40"],
  ["-5 then 3", "5 then -3"],
  ["9–11", "9 11"],
  ["30% then 40", "30 then 40%"],
]) {
  test("both directions keep original amounts for " + a, () => {
    expect(event(a, b).later).toEqual([a]);
    expect(event(b, a).later).toEqual([b]);
  });
}
