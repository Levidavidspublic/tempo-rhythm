import { expect, test } from "bun:test";
import { applyUserEdit, BRIEF_LIMITS, type Brief, editFromInput } from "./brief";

const empty: Brief = { room_id: "r", purpose: null, roles: [], decisions: [], open_questions: [], version: 1 };
test("a line that is too long is refused, and one at the limit is kept whole", () => {
  const [text, duty] = ["a".repeat(BRIEF_LIMITS.text), "b".repeat(BRIEF_LIMITS.duty)];
  expect(editFromInput({ decisions: [`${text}a`] })).toBeNull();
  expect(editFromInput({ open_questions: ["Short", `${text}a`] })).toBeNull();
  expect(editFromInput({ roles: [{ handle: "coach", duty: `${duty}b` }] })).toBeNull();
  const edit = editFromInput({ decisions: [`  ${text}  `], open_questions: [text], roles: [{ handle: "coach", duty }] });
  expect(edit && applyUserEdit(empty, edit)).toMatchObject({ decisions: [{ text }], open_questions: [{ text }], roles: [{ duty }] });
});
