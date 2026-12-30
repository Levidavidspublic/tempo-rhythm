import { expect, test } from "bun:test";
import { groups, shelf } from "../../apps/web/lib/parts/addons/catalog";
import { decode, encode, fromPage, group, line, ready, saved, template } from "../../apps/web/lib/parts/addons/piece";
import { operations, type Undo } from "../../apps/web/lib/insforge/flow/operations";
import { practice } from "../../apps/web/lib/insforge/flow/practice";

test("four distinct pieces per group survive file and template round trips", () => {
  expect(new Set(shelf.map(row => row[0])).size).toBe(24);
  for (const kind of groups) expect(shelf.filter((_, i) => group(i) === kind)).toHaveLength(4);
  shelf.forEach((row, i) => {
    const piece = ready(i);
    expect(piece.steps.map(line)).toEqual(row.slice(1));
    expect(decode(encode(piece))).toEqual(piece);
    expect(saved(template(piece))).toEqual(piece);
    expect(fromPage(template(piece).body, i)).toEqual(piece);
    expect(row.join(" ")).not.toMatch(/[<>:/@]/);
  });
});

test("reject unknown fields, duplicates, commands, addresses and invalid references", () => {
  for (const patch of [{ url: "https://example.invalid" }, { script: "run" }, { rights: [] },
    { version: 2 }, { base: 24 }, { base: -1 }, { base: "0" }, { steps: [] },
    { steps: [null] }, { steps: [72] }, { steps: [1.5] }, { steps: Array(13).fill(1) }])
    expect(decode(JSON.stringify({ ...ready(0), ...patch }))).toBeNull();
  for (const raw of ["null", "[]", "{", " ".repeat(600), '{"version":0,' + encode(ready(0)).slice(1)])
    expect(decode(raw)).toBeNull();
});

test("page answers and private names cannot reach the file or be mistaken for editable prompts", () => {
  const personal = "טל • Private notes and phone";
  const piece = fromPage("## " + line(15) + "\n" + personal + "\n## " + personal, 4);
  expect(piece.steps).toEqual([15, 13]);
  const row = template(piece, personal);
  expect(encode(saved(row)!)).not.toContain(personal);
  expect(row.body).not.toContain(personal);
  expect(saved({ ...row, body: row.body + personal })).toBeNull();
  expect(fromPage(("## " + personal + "\n").repeat(50), 0).steps).toHaveLength(12);
});

test("owner can change, archive and undo without changing an existing page", async () => {
  const { client, account } = practice();
  const uid = account.user.id;
  let undo: Undo | undefined;
  const ops = operations(client, uid, item => { undo = item; });
  const first = template(ready(1));
  const id = await ops.create("templates", first);
  const body = first.body + "\nMy own answer";
  await ops.create("notes", { title: "Test", body });
  await ops.update("templates", id, template(ready(2)));
  await ops.remove("templates", id);
  expect(await client.list(uid, "templates")).toHaveLength(0);
  expect((await client.list(uid, "notes"))[0].body).toBe(body);
  await undo!.restore();
  expect(saved((await client.list(uid, "templates"))[0])).toEqual(ready(2));
  await expect(client.list(crypto.randomUUID(), "templates")).rejects.toBeDefined();
});

test("routine, focus and study copies use only the public prompts", async () => {
  const { copyFor, exampleDestination } = await import("../../apps/web/lib/parts/addons/use");
  const rows: unknown[] = [];
  const destination = exampleDestination(rows);
  for (const index of [0, 16, 20]) {
    const item = copyFor(ready(index))!;
    expect(item.kind).toBe(index === 16 ? "card" : "routine");
    await destination.save(item);
    expect(item.body.split("\n")).toEqual(shelf[index].slice(1));
  }
  expect(rows).toHaveLength(3);
  expect(copyFor(ready(4))).toBeNull();
});

test("own headings and list steps survive exactly, answers stay private", () => {
  const piece = fromPage("## Fill the kettle\nPrivate answer\n- Stretch my back\n1. Feed the cat", 4);
  expect(piece.steps.map(line)).toEqual(["Fill the kettle", "Stretch my back", "Feed the cat"]);
  expect(saved(template(piece))).toEqual(piece);
  expect(decode(encode(piece))).toEqual(piece);
  expect(encode(piece)).not.toContain("Private answer");
  for (const bad of ["<script>", "example.com", "x@y.test", "https://example.net", "x".repeat(121),
    "[a](b)", "javascript:alert(1)", "127.0.0.1", "a\nb", "  ", "user。com", "a\u202eb"]) {
    expect(decode(JSON.stringify({ ...ready(0), steps: [bad] }))).toBeNull();
  }
});

test("each study prompt makes a card", async () => {
  const use = await import("../../apps/web/lib/parts/addons/use");
  expect(use.cardsFor(ready(16)).map(card => card.body)).toEqual(shelf[16].slice(1));
});

test("Energy board is a checked dashboard, coach ways provide an editable draft", async () => {
  const use = await import("../../apps/web/lib/parts/addons/use");
  expect(use.boardFor(ready(10))?.blocks.some(b => b.source === "energy")).toBe(true);
});

test("coach way opens all prompts without replacing earlier writing", async () => {
  const use = await import("../../apps/web/lib/parts/addons/use");
  expect(use.coachDraft(ready(12), "My words")).toBe(["My words", ...shelf[12].slice(1)].join("\n"));
});

test("dashboard files keep checked layout only, with no arbitrary block fields", async () => {
  const { boardFor } = await import("../../apps/web/lib/parts/addons/use");
  for (const index of [8, 9, 10, 11]) {
    const { blocks } = boardFor(ready(index))!;
    const board = { layout: "columns" as const, blocks };
    const piece = { ...ready(index), board };
    expect(saved(template(piece))).toEqual(piece);
    expect(boardFor(decode(encode(piece))!)?.layout).toBe("columns");
    expect(decode(encode({ ...ready(0), board }))).toBeNull();
    for (const patch of [{ source: "https://example.test" }, { rights: ["write"] }, { settings: { limit: 13 } }]) {
      const bad = { ...piece, board: { ...board, blocks: [{ ...blocks[0], ...patch }] } };
      expect(decode(JSON.stringify(bad))).toBeNull();
    }
  }
});

test("plain text in both languages round trips without carrying page prose", () => {
  const piece = fromPage("## להכין תה\nDon't share me\n- Open the window.", 4);
  expect(decode(encode(piece))?.steps).toEqual(["להכין תה", "Open the window."]);
  expect(encode(fromPage("Private answer only", 4))).not.toContain("Private");
});

test("everyday punctuation survives page, file, and template without list formatting", () => {
  const lines = ["Breakfast: oats", "Tea & toast", "Call mum (short)", "☕ Coffee", "Milk/eggs",
    "Rest 50%", "[ ] Pack bag", "**Bold step**", "[x] **Done**", "Tea: 5 minutes", "🌿 Water plants"];
  const piece = fromPage(lines.map(s => "- " + s).join("\n"), 4);
  expect(piece.steps.map(line)).toEqual([...lines.slice(0, 6), "Pack bag", "Bold step", "Done", ...lines.slice(9)]);
  expect(decode(encode(piece))).toEqual(piece);
  expect(saved(template(piece))).toEqual(piece);
});

test("unsafe prompts cannot be imported even with everyday punctuation allowed", () => {
  for (const bad of ["https://localhost", "http:foo", "open file:/etc", "data:text/html,Hello",
    "mailto:me", "javascript:alert(1)", "//host/path", "tel:123", "123/45", "foo\u200bbar",
    "foo\u2060bar", "a\u034fb", "a\u3164b", "<b>hello</b>", "a@b", "192.168.1.1", "foo.com/path"]) {
    expect(decode(encode({ ...ready(4), steps: [bad] }))).toBeNull();
  }
});

test("refused lines stay in a private rewrite draft, never in the file", () => {
  const long = "x".repeat(121);
  const piece = fromPage("## Tea & toast\nPrivate answer\n- example.com\n- " + long, 4);
  expect(piece.rewrite).toEqual(["Tea & toast", "example.com", long]);
  expect(encode(piece)).not.toContain("example.com");
  expect(encode(piece)).not.toContain(long);
  expect(encode(piece)).not.toContain("Private answer");
});

test("dashboard labels with a middle dot stay in preview", () => {
  const labels = ["Energy needed", "Focus minutes · last 7 days", "Check-ins · last 7 days"];
  const piece = fromPage(labels.map(s => "- " + s).join("\n"), 8);
  expect(piece.steps.map(line)).toEqual(labels);
  expect(piece.rewrite).toBeUndefined();
  expect(decode(encode(piece))).toEqual(piece);
});
