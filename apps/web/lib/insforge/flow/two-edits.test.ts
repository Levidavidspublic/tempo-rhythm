import { expect, test } from "bun:test";
import { reconcile } from "./two-edits";

const page = (body: string, title = "Title") => ({ title, body });
const base = page("north\n\nsouth");
test("identical writes and independent paragraphs converge", () => {
  const local = page("east\n\nsouth");
  expect(reconcile(base, local, local)).toEqual(local);
  expect(reconcile(base, local, page("north\n\nwest"))).toEqual(page("east\n\nwest"));
  expect(reconcile(base, local, page(base.body, "New"))).toEqual(page(local.body, "New"));
});

test("ask on overlapping edits, moved paragraphs, structural Markdown and ambiguous titles", () => {
  const mine = page("east\n\nsouth");
  for (const body of ["west\n\nsouth", "south\n\nnorth", "north\n\nsouth\n\nwest", "north\n\n```"]) {
    expect(reconcile(base, mine, page(body))).toBeUndefined();
  }
  expect(reconcile(base, page("a", "One"), page("a", "Two"))).toBeUndefined();
});
