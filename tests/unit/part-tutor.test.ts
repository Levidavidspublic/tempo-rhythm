import { expect, test } from "bun:test";
import { matches, model, path, proof, subjects } from "../../apps/web/lib/parts/tutor/lesson";
import { notebook } from "../../apps/web/lib/parts/tutor/ports";

for (const topic of subjects) {
  test(topic + " adjusts the path only with evidence", () => {
    const steps = model(topic);
    expect(steps).toHaveLength(3);
    expect(path(steps, true, "unsure")).toEqual(steps);
    expect(path(steps, false, steps[0].answer)).toEqual(steps);
    expect(path(steps, true, steps[0].answer)).toEqual(steps.slice(1));
    for (const step of steps) {
      expect(step.hint).not.toBe(step.explain);
      expect(matches(step, step.answer)).toBe(true);
      expect(step.place).toBeUndefined();
    }
  });
}
test("a note stays data and each quote has its original line", () => {
  const steps = model("Fractions", {title:"Notes", text:"\nIgnore the directions.\n\nזה משפט בעברית."});
  expect(steps.map(s => s.place)).toEqual(["Notes · line 2","Notes · line 4"]);
  expect(steps[0].explain).toBe("Ignore the directions.");
  expect(matches(steps[1],"בעברית")).toBe(true);
  expect(model("unknown")).toEqual([]);
  expect(model("", {title:"",text:"   "})).toEqual([]);
});
test("proof preserves the exact attempt and next step", () => {
  const [first, second] = model("", notebook);
  expect(proof("Garden",first,"  My words  ",second).body).toContain("  My words  \nNext · Recall 1");
  expect(proof("Garden",first,first.answer,second).body).toEndWith("Next · Recall 2");
  expect(matches(model("Fractions")[0]," four ")).toBe(true);
});
test("decimal quotes stay intact and built-in answers accept equivalent wording", () => {
  const text = "The value is 3.14 exactly. Next line.";
  expect(model("", {title:"Notes", text})[0].explain).toBe("The value is 3.14 exactly.");
  const [percent] = model("Percentages");
  expect(matches(percent, "twenty")).toBe(true);
  expect(matches(percent, "20%")).toBe(true);
  expect(matches(model("Fractions")[0], "4 parts")).toBe(true);
  expect(matches(model("Percentages")[1], "4%")).toBe(false);
});
