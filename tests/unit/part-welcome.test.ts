import { expect, test } from "bun:test";
import { decode, key, skip, stages, exampleHint } from "../../apps/web/lib/parts/welcome/progress";

test("skip never opens a step without its task", () => {
  expect(stages.map(skip)).toEqual(["size","motion","sound","task","done","done","done","done"]);
});
test("resume only known choices and valid references", () => {
  const task = crypto.randomUUID();
  const step = crypto.randomUUID();
  const state = { task, step, stage: "try", paused: true, direct: false, sound: true };
  expect(decode(JSON.stringify({ ...state, title: "never store this" }))).toEqual(state);
  expect(decode(JSON.stringify({stage: "try",task})).stage).toBe("step");
  expect(decode(JSON.stringify({stage: "try",task: "bad",step})).stage).toBe("task");
  for (const raw of ["{",null,'{"stage":"__proto__"}']) expect(decode(raw)).toEqual({stage:"voice"});
  expect(key("a")).not.toBe(key("b"));
});
test("the local prompt changes with the chosen voice", () => {
  expect(exampleHint.prompt(true).length).toBeLessThan(exampleHint.prompt(false).length);
});

test("missing progress is quiet, unreadable progress warns before saving", () => {
  let warnings = 0;
  const warn = () => { warnings++; };
  expect(decode(null, warn)).toEqual({stage:"voice"});
  expect(decode('{"stage":"sound"}', warn).stage).toBe("sound");
  expect(warnings).toBe(0);
  expect(decode("{", warn)).toEqual({stage:"voice"});
  expect(warnings).toBe(1);
});
