import { expect, test } from "bun:test";
import { calendar } from "../insforge/flow/dates";
import { overlapHint } from "./overlap";
const cal = calendar("UTC");
const at = (time: string) => cal.at("2026-12-29",time);
const lunch = {id:"l", version:1,title:"Lunch",startsAtMs:at("12:00"), endsAtMs:at("13:00")};
test("an event inside lunch needs a full gap after adjacent commitments",()=>{
  const next = {...lunch,id:"n",startsAtMs:at("13:15"),endsAtMs:at("13:40")};
  expect(overlapHint(cal,[next,lunch],"",at("12:10"),at("12:35"))).toBe("25 minutes overlap with Lunch. Next free time 13:40.");
  expect(overlapHint(cal,[lunch],"l",at("12:10"),at("12:35"))).toBe("");
  expect(overlapHint(cal,[lunch],"",at("11:10"),at("12:00"))).toBe("");
  expect(overlapHint(cal,[lunch],"",at("11:10"),at("13:15"))).toContain("60 minutes overlap");
});
