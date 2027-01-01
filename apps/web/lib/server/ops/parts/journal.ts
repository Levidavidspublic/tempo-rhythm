import { concern } from "../../../ai/crisis";
import { fail } from "../../../insforge/flow/contract";
import { validDay, week } from "../../../insforge/flow/dates";
import { exampleCoach } from "../../../parts/journal/coach";
import type { Words } from "../../../parts/journal/model";
import { type AreaHandler, flowSql } from "../flow/proposals";

function validate(value: unknown, daily: boolean): Words {
  const w = value as Words;
  if (!w || typeof w.coach !== "boolean" || typeof w.skipped !== "boolean" ||
      !Array.isArray(w.sources) || w.sources.length > 8 ||
      (daily ? w.sources.length || w.next !== "" : w.coach || w.mood !== "" || w.skipped))
    return fail("validation");
  const fields = [w.body, w.mood, w.helped, w.next, ...w.sources];
  if (fields.some(s => typeof s !== "string" || s.includes("\0")) ||
      fields.join("").length > 60000 || (w.coach && !w.body.trim())) return fail("validation");
  if (w.coach && (fields.some(s => concern(s)) || concern(fields.join("\n"))))
    return fail("validation");
  const { body, mood, helped, next, skipped, coach, sources } = w;
  return { body, mood, helped, next, skipped, coach, sources };
}

export const journal: AreaHandler = async ({ u, op, input, db }) => {
  const { day, kind, revision } = input;
  // A tab may outlive its sign-in. Never save a previous person's draft to a new session.
  if (input.account !== u) return fail("session");
  if (typeof day !== "string" || !validDay(day) || day < "0001-01-01") return fail("validation");
  const run = (action: string, args: Record<string, unknown>) => flowSql(db, "flow_journal", u, action, { day, ...args });
  if (op === "journal.read") return run("read", {});
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) return fail("validation");
  if (op === "journal.coach") {
    const { body } = await run("coach", { revision });
    if (typeof body !== "string" || concern(body)) return fail("forbidden");
    // Example Coach. No outbound request, chat history or memory.
    return { reply: exampleCoach.reflect(body) };
  }
  if (op !== "journal.write" || !(kind === "day" || (kind === "week" && week(day) === day)))
    return fail("validation");
  return run("write", { kind, revision, words: validate(input.words, kind === "day") });
};
