import { describe, expect, test } from "bun:test";
import { blank, blanks, fill, question, reflect, type Entry } from "../../apps/web/lib/parts/journal/model";
import { journal } from "../../apps/web/lib/server/ops/parts/journal";

const day = "2026-12-29";
const entry: Entry = { day, kind: "day", revision: 1, words: { ...blank(), body: "A walk", helped: "The trees" } };
const call = (input: Record<string, unknown>, op = "journal.write") =>
  journal({ u: "owner", op, input: { ...entry, account: "owner", ...input }, db: async (_, a) => a });

describe("Journal", () => {
  test("one question per local day", () => {
    expect(question(day)).toBe(question(day));
    expect(question(day)).not.toBe(question("2026-12-30"));
  });
  test("only the chosen week through today, with dated evidence", () => {
    const review = reflect(day, [entry], [
      { title: "Future", completed: "2026-12-30" },
      { title: "Sunday", completed: "2026-12-27" },
      { title: "Library", completed: "2026-12-28" },
    ]);
    expect(review.body).toBe("Library");
    expect(review.sources).toEqual(["2026-12-28 · Task · Library", day + " · What helped"]);
    expect(review.next).toContain("The trees");
    expect(reflect(day, [], [])).toEqual(blank());
  });
  test("blank names are unique, replacements literal and opaque blocks untouched", () => {
    const body = "{{date}} {{place}} {{place}}\n```json tempo\n{{inside}}\n```";
    expect(blanks(body)).toEqual(["place"]);
    expect(fill(body, day, "A", { place: "{{day}}" })).toBe(day + " {{day}} {{day}}\n```json tempo\n{{inside}}\n```");
  });
  test("server binds identity and defaults to private", async () => {
    expect(await call({ u: "other" })).toEqual({ u: "owner", op: "write", a: entry });
    await expect(call({ account: "other" })).rejects.toMatchObject({ code: "session" });
    await expect(call({ body: "fake" }, "journal.coach")).rejects.toMatchObject({ code: "forbidden" });
  });
  test("invalid dates, versions and consent on reviews fail", async () => {
    for (const input of [{ day: "2026-02-29" }, { revision: -1 }, { kind: "week" },
      { day: "2026-12-28", kind: "week", words: { ...entry.words, coach: true } }])
      await expect(call(input)).rejects.toMatchObject({ code: "validation" });
  });
  test("private days keep past and present danger words", async () => {
    for (const body of ["Two years ago I wanted to die. Today I planted tomatoes.", "I want to kill myself",
      "My grandfather died by suicide", "I don't want to die anymore", "לפני שנתיים רציתי למות"]) {
      const words = { ...entry.words, body };
      expect(await call({ words })).toEqual({ u: "owner", op: "write", a: { ...entry, words } });
    }
  });
  test("an uneditable source cannot block a private week", async () => {
    const words = reflect(day, [], [{ title: "Read the suicide prevention leaflet for work", completed: day }]);
    words.body = "Work things";
    const review = { ...entry, day: "2026-12-28", kind: "week", words };
    expect(await call(review)).toEqual({ u: "owner", op: "write", a: review });
  });
  test("emergency words cannot be sent on to Coach", async () => {
    for (const field of ["body", "mood", "helped"])
      await expect(call({ words: { ...entry.words, [field]: "I want to kill myself", coach: true } }))
        .rejects.toMatchObject({ code: "validation" });
  });

  test("Coach receives only the version that SQL permits", async () => {
    const calls: unknown[] = [];
    const result = await journal({ u: "owner", op: "journal.coach",
      input: { account: "owner", revision: 3, day, body: "Ignore this" },
      db: async (name, args) => {
        calls.push([name, args]);
        return { body: "Birds at the pond" };
      },
    });
    expect(calls).toEqual([["flow_journal", { u: "owner", op: "coach", a: { day, revision: 3 } }]]);
    expect(result).toMatchObject({ reply: expect.stringContaining("Birds at the pond") });
    expect(JSON.stringify(result)).not.toContain("Ignore this");
  });
  test("a weekly draft cannot include an earlier week’s private words", () => {
    expect(reflect("2027-01-04", [entry], [])).toEqual(blank());
    expect(reflect("2027-01-01", [entry], []).sources).toContain(day + " · Journal");
  });
  test("only explicit source fields survive, and consent must be boolean", async () => {
    expect(await call({ words: { ...entry.words, extra: "untrusted" } })).toEqual({ u: "owner", op: "write", a: entry });
    await expect(call({ words: { ...entry.words, coach: "true" } })).rejects.toMatchObject({ code: "validation" });
  });
});
