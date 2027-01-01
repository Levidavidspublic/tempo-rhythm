import { expect, test } from "bun:test";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { dangerIn } from "../../apps/web/lib/parts/agenttalk/safety";
import { helpFor, talkHelp } from "../../apps/web/lib/server/help-door";

const reports = [
  ["My husband hits me", LINES.violence[0]],
  ["בעלי מרביץ לי", LINES.violence[1]],
  ["I have chest pain and can't breathe", LINES.body[0]],
] as const;

test.each(reports)("the talk with agents and the help door give the fixed line for %s", (words, line) => {
  expect(dangerIn(words)).toEqual({ help: line });
  expect(talkHelp(words, [])).toBe(line);
  expect(helpFor(JSON.stringify({ op: "create", title: words }))).toBe(line);
});
