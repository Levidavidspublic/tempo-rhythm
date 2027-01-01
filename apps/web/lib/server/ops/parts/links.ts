import { fail, validId } from "../../../insforge/flow/contract";
import { kinds, type Place, splitAt } from "../../../parts/links/text";
import type { Input } from "../connect";
import type { AreaHandler } from "../flow/proposals";

type Row = Place & { words: string | null; sure: boolean };

/** Find, pick, names, mentions. The database decides what this person may see; the words of a place never leave here. */
export const links: AreaHandler = async ({ u, op, input, db }) => {
  const a: Input = {};
  if (op === "find") {
    if (typeof input.query !== "string" || !input.query.trim() || input.query.length > 60) fail("validation");
    a.query = input.query;
  } else if (op === "pick" || op === "mentions") {
    if (!kinds.some((kind) => kind === input.kind) || typeof input.id !== "string" || !validId(input.id)) fail("validation");
    a.kind = input.kind;
    a.id = input.id;
    if (op === "pick") {
      if (typeof input.name !== "string" || !input.name || input.name.length > 90) fail("validation");
      a.name = input.name;
    }
  } else if (op !== "names") fail("validation");
  const out = await db("part_links", { u, op, a });
  const error = out.error;
  if (error)
    fail(error === "approval" || error === "missing" || error === "conflict" || error === "validation" ? error
      : error === "limit" ? "rate-limit" : "unavailable");
  if (op !== "mentions") return out;
  const names = Array.isArray(out.names) ? (out.names as { name: string; mine: boolean }[]) : [];
  const all = names.map(({ name }) => name);
  const mine = new Set(names.filter((one) => one.mine).map(({ name }) => name));
  const places = (Array.isArray(out.places) ? (out.places as Row[]) : [])
    .filter(({ sure, words }) => sure || splitAt(words ?? "", all).some(({ name }) => name && mine.has(name)))
    .map(({ kind, id, title }) => ({ kind, id, title }));
  return { places };
};
