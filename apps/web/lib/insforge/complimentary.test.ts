import { expect, test } from "bun:test";
import { readBenefit } from "./complimentary";

const owner = async () => "owner";
const grant = async () => ({ data: true, error: null });

test("verified session receives a valid grant", async () => {
  expect(await readBenefit("owner", owner, grant)).toBe("included");
});

test("no user or different session never reads a grant", async () => {
  let called = false;
  const check = async () => {
    called = true;
    return grant();
  };
  expect(await readBenefit("", owner, check)).toBe("absent");
  expect(await readBenefit("other", owner, check)).toBe("absent");
  expect(called).toBe(false);
});

test("session switch in flight discards the result", async () => {
  let uid = "owner";
  const check = async () => {
    uid = "other";
    return grant();
  };
  expect(await readBenefit("owner", async () => uid, check)).toBe("absent");
});

test("errors and non-boolean grants fail closed", async () => {
  for (const data of [false, null, 1, "true", [true]]) {
    const result = await readBenefit("owner", owner, async () => ({ data, error: null }));
    expect(result).toBe(data === false ? "absent" : "unavailable");
  }
  const denied = async () => ({ data: true, error: "denied" });
  expect(await readBenefit("owner", owner, denied)).toBe("unavailable");
  const offline = async () => {
    throw new Error("offline");
  };
  expect(await readBenefit("owner", owner, offline)).toBe("unavailable");
});

test("an identity service error is distinct from an ordinary denial", async () => {
  const broken = async () => {
    throw new Error("no session service");
  };
  expect(await readBenefit("owner", broken, grant)).toBe("unavailable");
  const absent = async () => ({ data: false, error: null });
  expect(await readBenefit("owner", owner, absent)).toBe("absent");
  expect(await readBenefit("owner", owner, grant)).toBe("included");
});
