import { expect, test } from "bun:test";
import type { NextRequest } from "next/server";
import { sourcesUploadRoute } from "../../apps/web/lib/server/ops/sources";
import { pdf } from "../../apps/web/lib/sources/readers/pdf.fixture";
import { contextMessage, finishAnswer, parseChips, searchContext } from "../../apps/web/lib/sources/search";

const id = "00000000-0000-4000-8000-000000000001";
const chunkId = "00000000-0000-4000-8000-000000000002";
const position = { page: 9, ord: 8, chunkId };
const hit = { id, name: "Island.pdf", kind: "file", content: "Coastal path", ...position };

test("page selection survives prompt, citation and stored chip parsing without passage text", async () => {
  const ctx = await searchContext(id, "What is on page 9?", null, {
    db: async (_, args) => {
      expect(args.a).toMatchObject({ page: 9 });
      return { hits: [{ ...hit, page: 7 }, hit] };
    },
  });
  expect(ctx.items).toHaveLength(1);
  expect(contextMessage(ctx)).toContain('file "Island.pdf" · page 9');
  const answer = finishAnswer("A trail [S1]", ctx);
  expect(parseChips(JSON.parse(JSON.stringify(answer.sources)))).toEqual([
    { ref: "S1", kind: "file", id, name: hit.name, ...position },
  ]);
});

test("keyword and vector hits deduplicate by passage, even for repeated words", async () => {
  const ctx = await searchContext(id, "Coastal", null, {
    embed: async () => [[1]],
    db: async (name) => name === "source_context" ? { hits: [hit] } : {
      hits: [{ ...hit, source_id: id }, { ...hit, source_id: id, chunkId: id, page: 10, ord: 9 }],
    },
  });
  expect(ctx.items.map((item) => item.page)).toEqual([9, 10]);
});

async function request(fields: Record<string, string>, pages?: string[]) {
  const form = new FormData();
  for (const [k,v] of Object.entries(fields)) form.append(k,v);
  if (pages) form.append("file", new File([pdf(pages).bytes], "Island.pdf"));
  const calls: Record<string, unknown>[] = [];
  const response = await sourcesUploadRoute(new Request("http://localhost/api/sources/upload", {
    method: "POST", headers: { "x-tempo-session": "1" }, body: form,
  }) as NextRequest, async (_, args) => {
    calls.push(args);
    return args.op === "add" ? { id } : { ok: true };
  }, async () => id);
  return { calls, body: await response.json() };
}

test("only confirmed PDF text goes to storage, with no text in upload metadata", async () => {
  expect((await request({}, ["Island"])).calls).toHaveLength(0);
  const { calls, body } = await request({ confirmed: "yes" }, ["Harbour", "", "Docks"]);
  expect(body.source).toMatchObject({ kind: "pdf", chunks: 2, reading: { read: 2, total: 3, skipped: [2] } });
  expect(JSON.stringify(body)).not.toContain("Harbour");
  expect(calls[0].a).toMatchObject({ chunks: [{ text: "Harbour", ord: 0, page: 1 }, { text: "Docks", ord: 1, page: 3 }] });
  expect(JSON.stringify(calls)).not.toContain("%PDF");
  const blank = await request({ confirmed: "yes" }, [""]);
  expect(blank.calls).toHaveLength(0);
  expect(blank.body.error).toContain("no readable text");
});

test("passage lookup passes exact coordinates and permanent removal requires confirmation", async () => {
  const lookup = await request({ action: "passage", id, chunkId, page: "9", ord: "8" });
  expect(lookup.calls).toEqual([{ u: id, op: "passage", a: { id, ...position } }]);
  expect((await request({ action: "remove", id })).calls).toHaveLength(0);
  expect((await request({ action: "remove", id, confirmed: "yes" })).calls).toEqual([
    { u: id, op: "remove", a: { id, confirmed: true } },
  ]);
});
