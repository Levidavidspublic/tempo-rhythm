import { expect, test } from "bun:test";
import type { requestInsforgeOtp, verifyInsforgeOtp } from "@/app/sign-in/insforge-actions";
import type * as Web from "@/lib/insforge/flow/contract";
import type { Session as NativeSession } from "../../../../packages/utils/src/tempo-backend";
import { createFlow, type Session, type Task, type Proposal, type Today,
  type RequestResult, type VerifyResult } from "../../../../packages/core";
import { moveTodayItem } from "./Today";

// Keep this in the web tsconfig. Bun alone erases the types that the two shells share.
type Same<A, B> = [A, B] extends [B, A] ? true : false;
type Check<T extends true> = T;
type Deadline = { dueOn: string | null; dueDay: string | null };
export type ContractChecks = [
  Check<Same<Task, Web.Row<"tasks">>>,
  Check<Same<Proposal, Web.Proposal>>,
  Check<Web.Session extends Session ? true : false>,
  Check<NativeSession extends Session ? true : false>,
  Check<Same<RequestResult, Awaited<ReturnType<typeof requestInsforgeOtp>>>>,
  Check<Same<VerifyResult, Awaited<ReturnType<typeof verifyInsforgeOtp>>>>,
  Check<Same<Pick<Today["tasks"][number], keyof Deadline>, Deadline>>,
  Check<Same<Pick<Today["later"][number], keyof Deadline>, Deadline>>,
];

test("open_day preserves a date-only deadline in both lists", async () => {
  const row = { id: "a", title: "Read", doOn: null, timeEstimate: null,
    dueAt: Date.parse("2026-12-27T23:00Z"), dueOn: "2026-12-28", dueDay: "2026-12-28" };
  const flow = createFlow(async () => Response.json({ tasks: [row], later: [row] }), "America/New_York");
  const day = await flow.openDay("2026-12-28");
  for (const list of [day.tasks, day.later]) {
    expect(list[0].dueOn).toBe("2026-12-28");
    expect(list[0].dueDay).toBe("2026-12-28");
  }
});

test("Today refuses a disappeared row before sending a move", async () => {
  const item = { id: "a", title: "Read", kind: "block" as const, start: 10, end: 70 };
  const requests: unknown[] = [];
  const flow = createFlow(async (_, init) => {
    requests.push(JSON.parse(init.body));
    return Response.json({});
  }, "UTC");
  await expect(moveTodayItem(flow, [], item, 20)).rejects.toEqual({ code: "stale", retryable: false });
  expect(requests).toEqual([]);
  await moveTodayItem(flow, [{ _id: "a", updatedAt: 123 }], item, 20);
  expect(requests).toEqual([{ op: "move", kind: "block", id: "a", version: 123, startsAtMs: 20, endsAtMs: 80 }]);
});
