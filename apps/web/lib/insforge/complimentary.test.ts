import { expect, test } from "bun:test";
import { readBenefit } from "./complimentary";

const owner = async () => "owner";
const grant = async () => ({ data: true, error: null });

test("verified session receives a valid grant", async () => {
  expect(await readBenefit("owner", owner, grant)).toBe(true);
});

test("no user or different session never reads a grant", async () => {
  let called = false;
  const check = async () => {
    called = true;
    return grant();
  };
  expect(await readBenefit("", owner, check)).toBe(false);
  expect(await readBenefit("other", owner, check)).toBe(false);
  expect(called).toBe(false);
});

test("session switch in flight discards the result", async () => {
  let uid = "owner";
  const check = async () => {
    uid = "other";
    return grant();
  };
  expect(await readBenefit("owner", async () => uid, check)).toBe(false);
});

test("errors and non-boolean grants fail closed", async () => {
  for (const data of [false, null, 1, "true", [true]]) {
    expect(await readBenefit("owner", owner, async () => ({ data, error: null }))).toBe(false);
  }
  const denied = async () => ({ data: true, error: "denied" });
  expect(await readBenefit("owner", owner, denied)).toBe(false);
  const offline = async () => {
    throw new Error("offline");
  };
  expect(await readBenefit("owner", owner, offline)).toBe(false);
});
