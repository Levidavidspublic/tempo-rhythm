import { expect, mock, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import type { InsforgeSession } from "../../apps/web/lib/insforge/session";
import type { createLiveRows } from "../../apps/web/lib/insforge/use-live-rows";

if (process.env.PLAN_TIMELINE_FIXTURE !== "1") {
  test("InsForge planner regression runs with isolated provider mocks", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, PLAN_TIMELINE_FIXTURE: "1", NODE_ENV: "test",
        NEXT_PUBLIC_DATA_BACKEND: "insforge", NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS: "1" },
      stdout: "pipe", stderr: "pipe",
    });
    const [code, output, errors] = await Promise.all([
      child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
    ]);
    if (code !== 0) throw new Error(output + errors);
  }, 60_000);
} else {
  const { getE2eRowStore } = await import("../../apps/web/lib/insforge/e2e-row-store");
  const { toDateInputValue } = await import("../../apps/web/lib/calendar/date-math");
  const { LocaleProvider } = await import("../../apps/web/components/providers/LocaleProvider");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
  const store = getE2eRowStore();
  if (!store) throw new Error("InsForge local test store unavailable");
  const uid = "planner-owner";
  let session: InsforgeSession = { status: "signedIn", uid, email: "planner@example.test" };
  let reads = 0;
  mock.module("../../apps/web/lib/insforge/session", () => ({ useInsforgeSession: () => session }));
  mock.module("../../apps/web/lib/insforge/use-live-rows", () => ({
    useLiveRows(options: Parameters<typeof createLiveRows>[0]) {
      reads++;
      return store.select({ table: options.table, uid: options.uid! }, options);
    },
  }));
  const { PlanScreen } = await import("../../apps/web/app/(tempo)/plan/PlanScreen");
  const render = () => renderToStaticMarkup(createElement(LocaleProvider, null, createElement(PlanScreen)));
  const date = toDateInputValue(new Date());
  const row = (title: string, start: number, owner = uid, day = date, deleted: number | null = null) => ({
    table: "time_blocks",
    row: { id: title, title, user_id: owner, local_date: day, start_minute: start,
      starts_at_ms: start * 60_000, ends_at_ms: (start + 10) * 60_000, status: "planned", deleted_at: deleted },
  });
  test("OTP-only plan shows sorted own blocks for the current day and excludes removed blocks", () => {
    store.reset([row("Second block", 700), row("First block", 600), row("Other owner", 1, "other"),
      row("Other date", 1, uid, "2000-01-01"), row("Deleted title", 1, uid, date, 123)]);
    const html = render();
    expect(html).toContain("First block");
    expect(html.indexOf("Second block")).toBeGreaterThan(html.indexOf("First block"));
    for (const hidden of ["Other owner", "Other date", "Deleted title", "Sign in"]) {
      expect(html).not.toContain(hidden);
    }
    for (const label of ["New time block", "Edit time block", "Done", "Let it go", "Delete block"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Calendar events are not available");
  });
  test("empty and signed-out states differ and a signed-out user performs no reads", () => {
    store.reset();
    expect(render()).toContain("No time blocks scheduled");
    session = { status: "signedOut" };
    const previousReads = reads;
    const html = render();
    expect(html).toContain("Sign in");
    expect(html).not.toContain("<button");
    expect(reads).toBe(previousReads);
  });
}
