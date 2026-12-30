import { expect, test } from "bun:test";
import { kinds, makeZip, openZip } from "../../apps/web/components/flow/Transfer";

function fixture() {
  const book = new Map<(typeof kinds)[number], Record<string, unknown>[]>(kinds.map(k => [k, []]));
  book.set("Pages", [{ title: "ציפור", body: "<script>bad()</script>\n\nLast line 🐦" }]);
  book.set("Tasks", Array.from({ length: 81 }, (_, i) => ({ title: "Walk " + i, steps: [{ text: "Boots" }] })));
  return book;
}
test("a portable copy preserves all text, empty categories and steps, with inert offline HTML", async () => {
  const signal = new AbortController().signal;
  const book = fixture();
  const file = await makeZip(book, signal);
  expect(await openZip(file, signal)).toEqual(book);
  const bytes = await file.text();
  for (const kind of kinds) {
    expect(bytes).toContain(kind + ".md");
    expect(bytes).toContain(kind + ".json");
  }
  const index = bytes.split("index.html")[1]!;
  expect(index).toContain("1 page, 81 tasks");
  expect(index).toContain("&lt;script&gt;bad()");
  expect(index).not.toContain("<script>");
});
test("a bad checksum or a stopped job gives no preview", async () => {
  const controller = new AbortController();
  const file = await makeZip(fixture(), controller.signal);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const offset = Buffer.from(bytes).indexOf("Last line", Buffer.from(bytes).indexOf("Pages.json"));
  bytes[offset] = 65;
  await expect(openZip(new Blob([bytes]), controller.signal)).rejects.toThrow();
  controller.abort();
  await expect(makeZip(fixture(), controller.signal)).rejects.toThrow();
});
test("embedded page links keep their labels without account addresses", async () => {
  const book = fixture();
  book.set("Pages", [{
    body: "[Garden](/notes/00000000-0000-4000-8000-000000000001)",
    user_id: "not portable",
  }]);
  const signal = new AbortController().signal;
  const file = await makeZip(book, signal);
  const bytes = await file.text();
  expect(bytes).toContain("Garden");
  expect(bytes).not.toContain("00000000-0000");
  expect(bytes).not.toContain("not portable");
  await expect(openZip(file.slice(0, -22), signal)).rejects.toThrow();
});

test("the session guard precedes every operation and nested reads pin the owner", async () => {
  const sql = await Bun.file(new URL("../../insforge/migrations/20270102120000_transfer.sql", import.meta.url)).text();
  const guard = sql.indexOf("u is null or u is distinct from expected");
  expect(sql).toContain("u uuid := auth.uid()");
  expect(guard).toBeGreaterThan(0);
  expect(guard).toBeLessThan(sql.indexOf("if action="));
  expect(sql).toContain("t.user_id=$1");
  expect(sql).toContain("m.user_id=$1 and m.room_id=t.id");
  expect(sql).toContain("m.sender_kind='human'");
  expect(sql).toContain("m.user_id=$1 and m.conversation_id=t.id");
  expect(sql).toContain("o.user_id=$1 and o.note_id=t.id");
  expect(sql).toContain("p.user_id=$1 and p.note_id=t.id");
  expect(sql.match(/user_id=\$1 and habit_id=t.id/g)).toHaveLength(2);
  expect(sql).toContain("item||jsonb_build_object('id',fresh,'user_id',u)");
  expect(sql).toContain("from public,anon;");
  for (const k of kinds) expect(sql).toContain("when '" + k + "' then");
});
