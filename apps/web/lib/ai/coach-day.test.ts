import { expect, test } from "bun:test";
import { daySnapshot } from "./coach-day";
import { DAY_UNREAD } from "./now";

test("a failed account zone lookup leaves the day unread", async () => {
  const snapshot = await daySnapshot(
    async () => ({ tasks: [] }),
    { browser: null, own: Promise.reject(new Error("offline")) },
    async () => { throw new Error("offline"); }
  );
  expect(snapshot.message).toBe(DAY_UNREAD);
  expect(snapshot.mayName("unknown")).toBe(false);
});
