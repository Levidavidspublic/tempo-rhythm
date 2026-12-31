import { projectPageText } from "@tempo/utils";
import { concern } from "../../../ai/crisis";
import { fail, validId } from "../../../insforge/flow/contract";
import { matcher, shelves, type Home } from "../../../parts/search/find";
import type { AreaHandler } from "../flow/proposals";

const safeTerm = (s: unknown) =>
  typeof s === "string" && s.trim() && s.length <= 120 && concern(s) !== "clear";

export const search: AreaHandler = async ({ u, op, input, db }) => {
  const { query, id, terms, words, filename, file, shelf, before } = input;
  if (op === "find") {
    if (!safeTerm(query)) fail("validation");
  } else if (op === "restore") {
    if (!Array.isArray(terms) || terms.length > 8 || !terms.every(safeTerm)) fail("validation");
  } else if (op === "keep") {
    if (
      typeof words !== "string" ||
      words.length > 20000 ||
      (!words.trim() && !filename) ||
      concern(words) === "clear"
    )
      fail("validation");
    if (filename != null || file != null) {
      if (
        typeof filename !== "string" ||
        !filename.trim() ||
        filename.length > 255 ||
        /[\\/]/.test(filename) ||
        concern(filename) === "clear" ||
        concern(filename + "\n" + words) === "clear" ||
        typeof file !== "string" ||
        !file ||
        file.length > 409600 ||
        Buffer.from(file, "base64").toString("base64") !== file
      )
        fail("validation");
    }
  } else if (["discard", "sort", "download"].includes(op)) {
    if (typeof id !== "string" || !validId(id)) fail("validation");
    if (op === "sort" && !shelves.some((s) => s === shelf)) fail("validation");
  } else if (op !== "home" && op !== "clear") fail("validation");
  const result = await db("part_search", {
    u,
    op,
    a: { query, id, terms, words, filename, file, shelf, before },
  });
  if (result.error)
    fail(
      result.error === "approval"
        ? "approval"
        : result.error === "conflict"
          ? "conflict"
          : "unavailable"
    );
  if (op !== "find") return result;
  const { items, ...home } = result as Home;
  const rows = items.map((row) =>
    row.kind === "Pages" ? { ...row, body: projectPageText(row.body ?? "").searchText } : row
  );
  return { ...home, items: matcher(String(query)).find(rows) };
};
