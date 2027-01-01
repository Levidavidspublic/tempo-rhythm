import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fail, failureCodes } from "../../../insforge/flow/contract";
import { validBook, validReview } from "../../../parts/skills/engine";
import { readLibrary, readQuestions, exact } from "../../../parts/skills/library";
import type { AreaHandler } from "../flow/proposals";
function directory() {
  const local = join(process.cwd(), "lib/parts/skills/library");
  return existsSync(local) ? local : join(process.cwd(), "apps/web/lib/parts/skills/library");
}
export function library() {
  const dir = directory();
  const files: Record<string, string> = {};
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) return fail("validation");
    if (["index.json", "sources.md", "limits.md", "assessment.md"].includes(entry.name)) continue;
    if (!/^[a-z][a-z0-9-]{0,62}\.md$/.test(entry.name)) return fail("validation");
    files[entry.name] = readFileSync(join(dir, entry.name), "utf8");
  }
  return readLibrary(readFileSync(join(dir, "index.json"), "utf8"), files);
}
export function assessment() {
  return readQuestions(readFileSync(join(directory(), "assessment.md"), "utf8"));
}
export const personalSkills: AreaHandler = async ({ u, op, input, db }) => {
  if (
    process.env.NEXT_PUBLIC_TEMPO_PART_SKILLS !== "1" ||
    !["skills.read", "skills.save", "skills.review"].includes(op)
  )
    return fail("validation");
  const skills = library();
  const ids = skills.map((s) => s.id);
  const { book, version, reviews } = input;
  const validReviews = (v: unknown) =>
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.entries(v).every(([id, r]) => ids.includes(id) && validReview(r));
  if (
    op !== "skills.read" &&
    (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0)
  )
    return fail("validation");
  if (op === "skills.save" && (!exact(input, "version book") || !validBook(book, ids)))
    return fail("validation");
  if (op === "skills.review" && (!exact(input, "version reviews") || !validReviews(reviews)))
    return fail("validation");
  if (op === "skills.read" && !exact(input, "")) return fail("validation");
  const result = await db("flow_part_skills", { u, op, a: input });
  if ("error" in result)
    return fail(failureCodes.find((code) => code === result.error) ?? "unavailable");
  if (
    !validBook(result.book, ids) ||
    !Number.isInteger(result.version) ||
    !validReviews(result.reviews)
  )
    return fail("unavailable");
  return {
    version: result.version,
    book: result.book,
    owner: result.owner === true,
    reviews: result.owner === true ? result.reviews : {},
    skills,
    questions: assessment(),
  };
};
