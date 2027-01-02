import { expect, spyOn, test } from "bun:test";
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

test("a calendar tool round after local midnight filters tasks for the new date", async () => {
  const zone = "Asia/Jerusalem";
  const before = Date.parse("2026-12-01T21:59:00Z");
  const now = spyOn(Date, "now").mockReturnValue(before);
  try {
    const tasks = [
      { id: "a", status: "todo", title: "First draft", doOn: "2026-12-01" },
      { id: "b", status: "todo", title: "Publish draft", dueOn: "2026-12-02" },
      { id: "c", status: "done", title: "Closed task", doOn: "2026-12-02" },
    ];
    const snapshot = await daySnapshot(async () => ({ tasks, plan: { timezone: zone }, events: [], blocks: [] }),
      { browser: zone, own: Promise.resolve({ zone }) }, async () => ({ wordings: [], own: new Map() }), true);
    const query = (date: string) => snapshot.facts!.run(JSON.stringify({ op: "day", date }));
    expect((await query("2026-12-01")).message).toContain("First draft");
    now.mockReturnValue(before + 120_000);
    const next = await query("2026-12-02");
    expect(next.message).toContain("Publish draft");
    expect(next.line?.text).toContain("Publish draft");
    expect(next.message).not.toContain("First draft");
    expect(next.message).not.toContain("Closed task");
  } finally {
    now.mockRestore();
  }
});

test("a task that reports danger is not read out to the model with the day", async () => {
  const tasks = ["I can't breathe", "אני צריכה אמבולנס", "Buy an ambulance costume"]
    .map((title, i) => ({ id: String(i), status: "todo", title, doOn: "2026-12-01" }));
  const now = spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-01T10:00:00Z"));
  try {
    const snapshot = await daySnapshot(async () => ({ tasks, plan: { timezone: "UTC" }, events: [], blocks: [] }),
      { browser: "UTC", own: Promise.resolve({ zone: "UTC" }) }, async () => ({ wordings: [], own: new Map() }), true);
    const day = (await snapshot.facts!.run(JSON.stringify({ op: "day", date: "2026-12-01" }))).message;
    expect(day).toContain("ambulance costume");
    expect(day).not.toContain("breathe");
    expect(day).not.toContain("אמבולנס");
  } finally {
    now.mockRestore();
  }
});
