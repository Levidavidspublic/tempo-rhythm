import { describe, expect, test } from "bun:test";
import {
  LOCK_BODY,
  lockScreenContent,
  noticeId,
  planReminders,
  syncPlan,
  noticeTarget,
  taskFromNotice,
  taskPath,
} from "./notifications";

const settings = {
  pausedUntil: null,
  quietFrom: "22:00",
  quietTo: "07:00",
  timezone: "UTC",
  maxPerDay: 3,
};

describe("notifications", () => {
  test("plans a waiting task reminder and keeps lock-screen words generic", () => {
    const due = Date.UTC(2026, 11, 31, 15, 0, 0);
    const planned = planReminders(
      [{ id: "r1", kind: "task", dueAt: due, targetId: "task-1", state: "waiting" }],
      settings,
      due - 60_000,
    );
    expect(planned).toEqual([{ id: noticeId("task-1"), taskId: "task-1", at: due }]);
    expect(lockScreenContent()).toEqual({ title: "Tempo", body: "Time to check in." });
    expect(LOCK_BODY).toBe("Time to check in.");
    expect(LOCK_BODY).not.toContain("task-1");
    expect(taskPath("task-1")).toBe("/tasks#task-task-1");
    expect(taskFromNotice(noticeId("task-1"))).toBe("task-1");
  });

  test("a moved reminder replaces the old time and a finished one is removed", () => {
    const first = noticeId("task-1");
    const moved = syncPlan([{ id: first, at: 10 }], [{ id: first, taskId: "task-1", at: 20 }]);
    expect(moved.cancel).toEqual([first]);
    expect(moved.schedule).toEqual([{ id: first, taskId: "task-1", at: 20 }]);
    const gone = syncPlan([{ id: first, at: 20 }], []);
    expect(gone.cancel).toEqual([first]);
    expect(gone.schedule).toEqual([]);
  });

  test("a reminder that waited while the app was closed is offered when the app opens", () => {
    const due = Date.UTC(2026, 11, 31, 15, 0, 0);
    const opened = due + 5 * 60_000;
    const planned = planReminders(
      [{ id: "r1", kind: "task", dueAt: due, targetId: "task-1", state: "waiting" }],
      settings,
      opened,
    );
    expect(planned).toEqual([{ id: noticeId("task-1"), taskId: "task-1", at: opened }]);
    expect(noticeTarget(noticeId("task-1"), undefined)).toBe("task-1");
    expect(taskPath("task-1")).toBe("/tasks#task-task-1");
  });
});
