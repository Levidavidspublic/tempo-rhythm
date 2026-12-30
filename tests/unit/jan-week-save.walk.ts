// Run with bun --preload ./tests/unit/jan-week-save.walk.ts scripts/tempo-walk.ts
// The full app and beta share this walk's temporary database and browser cookies.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { steps } from "../../scripts/walk/calendar";
import { calendar, shift, week } from "../../apps/web/lib/insforge/flow/dates";

steps.unshift({
  name: "reviewed week survives reload and retry, then undoes together",
  async run({ page, width, beta, rows, user, other, flow }) {
    await flow("calendar");
    assert.equal(page.viewportSize()?.width, width);
    const origin = new URL(beta);
    origin.port = String(Number(origin.port) + 1);
    const pair = await page.goto("http://localhost:" + (process.env.TEMPO_WALK_CONVEX_PORT ?? 47120) + "/pair");
    assert.equal(pair?.status(), 200);
    await flow("calendar");
    const [prefs] = await rows`select time_zone, week_starts_on from user_preferences where user_id=${user.id} and deleted_at is null`;
    const timeZone = prefs?.time_zone ?? "UTC";
    const weekStart = shift(week(calendar(timeZone).date(), prefs?.week_starts_on), 7);
    const allocations = Array.from({ length: 14 }, (_, i) => ({
      date: shift(weekStart, Math.floor(i / 2)), title: "Review " + width + " " + i,
      startMinute: i % 2 ? 840 : 540, durationMinutes: 30,
    }));
    const preview = { reviewId: crypto.randomUUID(), weekStart, timeZone, allocations };
    const send = async (data: object, status: number) => {
      const response = await page.request.post(origin.origin + "/api/flow/week", {
        headers: { "x-tempo-session": "1", "x-tempo-zone": timeZone, "accept-encoding": "identity" },
        data: { op: "apply", preview, ...data },
      });
      const result = await response.json().catch(() => null);
      if (response.status() !== status) throw Error("HTTP " + response.status() + " " + result?.error + ", expected " + status);
      return result;
    };
    const saved = () => rows`select user_id,title from time_blocks where user_id in (${user.id},${other.id})
      and deleted_at is null and title like ${"Review " + width + " %"}`;
    await send({}, 403);
    assert.equal((await saved()).length, 0);
    // Refuse the third insert on the disposable database, then retry the exact preview.
    await rows`alter table time_blocks add constraint j14_fault check (title !~ '^Review (390|1280) 2$') not valid`;
    try {
      assert.equal((await send({ approved: true }, 503)).error, "unconfirmed");
    } finally {
      await rows`alter table time_blocks drop constraint j14_fault`;
    }
    assert.equal((await saved()).length, 0);
    const removed = await rows`select id from time_blocks where user_id=${user.id}
      and deleted_at is not null and title like ${"Review " + width + " %"}`;
    assert.equal(removed.length, 2);
    const { versions } = await send({ approved: true }, 200);
    await page.reload();
    await page.locator(".cal-heading").click();
    const picker = page.locator("[data-slot=calendar]");
    await picker.waitFor();
    const day = await page.evaluate(date => new Date(date + "T12:00:00").toLocaleDateString(), weekStart);
    const choice = picker.locator('button[data-day="' + day + '"]');
    if (!(await choice.count())) await picker.getByRole("button", { name: /next month/i }).click();
    await choice.click();
    for (const { title } of allocations.slice(0, 2)) {
      const handle = page.getByRole("button", { name: "Move or change length of " + title, exact: true });
      await expect(handle).toHaveCount(1);
      await expect(handle).toBeVisible();
    }
    assert.deepEqual((await send({ approved: true }, 200)).versions, versions);
    await send({ approved: true, preview: { ...preview, allocations: [
      { ...allocations[0], startMinute: 720 }, { ...allocations[1], title: "Review " + width + " clash" },
    ] } }, 409);
    const blocks = await saved();
    assert.equal(blocks.length, 14);
    assert(blocks.every(b => b.user_id === user.id));
    assert.deepEqual(blocks.map(b => b.title).sort(), allocations.map(a => a.title).sort());
    await send({ op: "undo", approved: true, versions: {} }, 409);
    assert.equal((await saved()).length, 14);
    await send({ op: "undo", approved: true, versions }, 200);
    assert.equal((await saved()).length, 0);
  },
});
