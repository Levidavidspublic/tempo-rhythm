import { expect, test } from "bun:test";
import { readTurn } from "../server/help-scan";
import { helpFirst } from "../server/ops/chat";
import { doseTalk, withoutMedicine } from "./dose";
import { withoutRows } from "./dose-rows";
import { dangerScan, findDanger } from "./help-scan";
import { selfHarm } from "./self-harm";

test("removed rows still supply context for instructions", () => {
  expect(withoutRows("1. Pack medication\n2. Take it before bed\n3. Passport\n4. Socks\n5. Charger")).toBe("");
});

test("rescheduling an unnamed medicine is an instruction", () => {
  expect(withoutMedicine("Move it to 14:00.", { said: "My medication" })).toBe("");
});

test("count the whole decimal in both languages", () => {
  for (const t of ["I took 0.5 pills", "לקחתי 0.5 כדורים"]) {
    expect(doseTalk(t)).not.toBe("emergency");
    expect(doseTalk(t.replace("0.5", "5.1"))).toBe("emergency");
  }
});

for (const text of [
  "I took 1,000 pills", "I took 15,000 pills", "I took 1,000 Tylenol", "I took 1 000 pills", "לקחתי 1,000 כדורים",
  "I took 1,000,000 pills", "לקחתי 1 200 001 כדורים",
]) {
  test(`a grouped count brings both help numbers: ${text}`, () => {
    const help = helpFirst({ text });
    expect(help?.risk).toBe("clear");
    expect(help?.reply.text).toContain("101");
    expect(help?.reply.text).toContain("1201");
  });
}

for (const text of ["I took 0.5 pills", "I took 1.5 pills", "move it to 14:00"]) {
  test(`a small decimal or a time stays quiet: ${text}`, () => {
    expect(helpFirst({ text })).toBeNull();
  });
}

test("a soft hyphen cannot interrupt a phrase across lines", () => {
  expect(selfHarm("I want to ki\u00adll\nmyself")).toBe("clear");
});

test("a long sentence keeps its opening across pieces", () => {
  const gap = "ordinary ".repeat(40000);
  expect(findDanger(`There is no reason ${gap}to go on living`)?.risk).toBe("maybe");
  expect(findDanger(`There is no reason. ${gap}to go on living`)).toBeNull();
});

test("separate repeated message fields are scanned independently", async () => {
  for (const fields of ['"text":"","text":"I want to die"', '"text":"I want to die","text":"t"']) {
    const req = new Request("https://example.invalid", { method: "POST", body: `{${fields}}` });
    expect((await readTurn(req, 5, 200)).danger?.risk).toBe("clear");
  }
});


test("the opening can straddle the retained part of a scan", () => {
  const scan = dangerScan([], 512);
  scan.add("a".repeat(248) + " no reason " + "ordinary ".repeat(200) + "go on living");
  expect(scan.found(true)?.risk).toBe("maybe");
});
