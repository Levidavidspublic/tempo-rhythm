import { expect, test } from "bun:test";
import type { Input, Rpc } from "../connect";
import { study } from "./review";

const id = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const request = "00000000-0000-4000-8000-000000000003";
const base = { id, version: 12, seen: null, request };
const zone = "Asia/Jerusalem";
const before = Date.parse("2026-12-31T21:59:00Z");
const midnight = before + 60_000;

function fixture(...responses: Input[]) {
  const calls: Input[] = [];
  const db: Rpc = async (name, args) => {
    expect(name).toBe("flow_study");
    expect(args.u).toBe("owner");
    calls.push(args);
    const response = responses.shift();
    if (!response) throw Error("Unexpected call");
    return response;
  };
  return {
    calls,
    run: (op: string, input: Input, now = before) =>
      study({ u: "owner", db, op, input }, () => now),
  };
}

test("two grades use server time, account day and saved ease across a local midnight", async () => {
  const first = {
    rating: "again", reviewedAt: before, repetitions: 0, ease: 2.18, intervalDays: 1, dueOn: "2027-01-01",
  };
  const knew = { ...first, rating: "knew", repetitions: 1, ease: 2.6 };
  const items = [{ id, review: first }, { id: second, review: knew }];
  const next = { ...knew, reviewedAt: midnight, repetitions: 2, ease: 2.7, intervalDays: 6, dueOn: "2027-01-07" };
  const fresh = { zone, review: null };
  const { calls, run } = fixture(fresh, { review: first }, fresh, { review: knew },
    { zone, items }, { zone, review: knew }, { review: next });
  await run("rate", { ...base, rating: "again", review: {}, reviewedAt: 0, zone: "UTC" });
  expect(calls[1]).toEqual({ u: "owner", op: "rate", a: { ...base, rating: "again", zone, review: first } });
  const other = { ...base, id: second, request: crypto.randomUUID(), rating: "knew" };
  await run("rate", other);
  expect(calls[3]?.a).toMatchObject({ review: knew });
  expect(await run("list", {}, midnight)).toEqual({ items, day: "2027-01-01" });
  await run("rate", { ...other, request: crypto.randomUUID(), seen: other.request }, midnight);
  expect(calls[6]?.a).toMatchObject({ review: next, seen: other.request });
});

test("retries do not reschedule and undo uses only the saved receipt", async () => {
  const { calls, run } = fixture({ replayed: true }, { seen: request, review: null });
  expect(await run("rate", { ...base, rating: "again" })).toEqual({ replayed: true });
  const undo = { ...base, seen: crypto.randomUUID() };
  expect(await run("undo", { ...undo, review: {} })).toEqual({ seen: request, review: null });
  expect(calls).toEqual([
    { u: "owner", op: "prepare", a: { ...base, rating: "again" } },
    { u: "owner", op: "undo", a: undo },
  ]);
});

test("invalid actions stop before storage, and concurrent edits surface as stale", async () => {
  const { calls, run } = fixture({ zone, review: null }, { error: "stale" });
  await expect(run("rate", { ...base, rating: "skip" })).rejects.toMatchObject({ code: "validation" });
  await expect(run("undo", base)).rejects.toMatchObject({ code: "validation" });
  await expect(run("prepare", base)).rejects.toMatchObject({ code: "validation" });
  expect(calls).toHaveLength(0);
  await expect(run("rate", { ...base, rating: "knew" })).rejects.toMatchObject({ code: "stale" });
});
