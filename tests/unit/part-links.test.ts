import { afterEach, expect, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { AtWords } from "../../apps/web/components/parts/links/Door";
import { splitAt, typedAt } from "../../apps/web/lib/parts/links/text";
import { links } from "../../apps/web/lib/server/ops/parts/links";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const u = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000003";
const ask = (op: string, input: Record<string, unknown>, db: Rpc) => links({ u, op, input, db, request: new Request("https://tempo.invalid") } as never);

test("letters after @ open the search, an address, @ alone and a finished sentence do not", () => {
  expect(typedAt("Call @wat")).toEqual({ start: 5, query: "wat" });
  expect(typedAt("@water the h")).toEqual({ start: 0, query: "water the h" });
  expect(typedAt("ל@מים")).toEqual({ start: 1, query: "מים" });
  for (const text of ["@", "Meet @ noon", "me@example", "me@example.com", "@home ", "@home, and", "@home\nnext", "no sign", "@one two three four five"])
    expect(typedAt(text), text).toBeNull();
});

test("only known names are links, and the longest name wins", () => {
  const names = ["Gym", "Gym (2)", "Gym bag"];
  const found = (text: string) => splitAt(text, names).flatMap(({ name }) => (name ? [name] : []));
  expect(found("@Gym and @Gym (2), @Gym bag.")).toEqual(["Gym", "Gym (2)", "Gym bag"]);
  expect(found("@Gymnast me@Gym @gym")).toEqual([]);
  for (const text of ["", "@", "a @Gym b", "@Gym@Gym (2)"]) expect(splitAt(text, names).map((part) => part.text).join("")).toBe(text);
});

test("off, a saved link reads as its plain words", () => {
  expect(renderToStaticMarkup(createElement(AtWords, { text: "Ask @Gym today" }))).toBe("Ask @Gym today");
});

test("the other side leaves out words that only look alike, and never sends the words of a place", async () => {
  const place = (title: string, words: string, sure = false) => ({ kind: "page", id, title, words, sure });
  const out = await ask("mentions", { kind: "task", id }, async () => ({
    names: [{ name: "Gym", mine: true }, { name: "Gym (2)", mine: false }],
    places: [place("Plan", "Go to @Gym"), place("Second", "Go to @Gym (2)"), place("Old", "secret words", true)],
  }));
  expect(out).toEqual({ places: [{ kind: "page", id, title: "Plan" }, { kind: "page", id, title: "Old" }] });
});

test("a wrong kind, id or name is refused before the database, and its refusals keep their meaning", async () => {
  const never: Rpc = async () => { throw Error("asked"); };
  for (const [op, input] of [["find", { query: " " }], ["find", { query: "x".repeat(61) }], ["pick", { kind: "room", id, name: "Gym" }],
    ["pick", { kind: "task", id: "1", name: "Gym" }], ["mentions", { kind: "task" }], ["erase", {}]] as const)
    await expect(ask(op, input, never)).rejects.toMatchObject({ code: "validation" });
  for (const code of ["approval", "missing", "conflict"])
    await expect(ask("pick", { kind: "task", id, name: "Gym" }, async () => ({ error: code }))).rejects.toMatchObject({ code });
});

const before = process.env.NEXT_PUBLIC_TEMPO_PART_LINKS;
afterEach(() => { if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_LINKS; else process.env.NEXT_PUBLIC_TEMPO_PART_LINKS = before; });
test("only an exact 1 opens the address", async () => {
  const { POST } = await import("../../apps/web/app/api/flow/links/route");
  for (const value of ["", "0", "true", "1 "]) {
    process.env.NEXT_PUBLIC_TEMPO_PART_LINKS = value;
    expect((await POST(new Request("https://tempo.invalid/api/flow/links", { method: "POST" }) as never)).status).toBe(404);
  }
  process.env.NEXT_PUBLIC_TEMPO_PART_LINKS = "1";
  expect((await POST(new Request("https://tempo.invalid/api/flow/links", { method: "POST", body: "{}" }) as never)).status).toBe(403);
});
