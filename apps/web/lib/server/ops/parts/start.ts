import { concern } from "../../../ai/crisis";
import { validDay } from "../../../insforge/flow/dates";
import { fail } from "../../../insforge/flow/contract";
import { valid, contract, divisible, steps } from "../../../parts/start/model";
import { type AreaHandler, flowSql } from "../flow/proposals";

export const start: AreaHandler = async ({ u, op, input, db }) => {
  // A tab may still be showing the previous account after a sign-in elsewhere.
  if (input.account !== u) return fail("session");
  if (op === "read") {
    const day = input.day;
    return flowSql(
      db,
      "flow_start",
      u,
      op,
      typeof day === "string" && validDay(day) ? { day } : {}
    );
  }
  const { revision, sheet, day } = input;
  if (
    op !== "save" ||
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    typeof day !== "string" ||
    !validDay(day) ||
    !valid(sheet)
  )
    return fail("validation");
  const values = [...Object.values(sheet.answers), sheet.draft?.text];
  if (values.some((text) => text && concern(text) === "clear")) return fail("validation");
  return flowSql(db, "flow_start", u, op, {
    revision,
    sheet,
    day,
    settings: contract(sheet, true),
    steps: divisible(sheet.answers.task) ? steps(sheet.answers.small === "Smaller") : [],
  });
};
