import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "pick, move, reload and open in a separate browser context",
    async run({ page, flow, api, user, other, rows, signedInTab, beta, width }) {
      const [before] = await rows`select public.flow_dash(${other.id},'read','{}') as data`;
      await flow("my-dashboard");
      await expect(page.locator(".content").getByRole("combobox", { name: "Layout" })).toHaveText(
        "A calm day"
      );
      const picker = page.locator(".content").getByRole("combobox", { name: "Layout" });
      async function pictures(stage: string, label: string) {
        const folder = process.env.DASH_PICTURES;
        if (!folder) return;
        const [old] =
          await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
        if (!old) await rows`insert into user_preferences(user_id) values(${user.id})`;
        try {
          for (const theme of ["light", "dark"]) {
            await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
            await flow("my-dashboard");
            await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
            await expect(picker).toHaveText(label);
            await page.evaluate(() => document.fonts.ready.then(() => undefined));
            expect(
              await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
            ).toBe(true);
            await page.screenshot({ path: `${folder}/workspace-${stage}-${width}-${theme}.png` });
          }
        } finally {
          await rows`update user_preferences set theme=${old?.theme ?? "system"} where user_id=${user.id}`;
        }
      }
      await pictures("before", "A calm day");
      await picker.click();
      await page.getByRole("option", { name: "Student", exact: true }).click();
      await expect(picker).toHaveText("Student");
      await expect(picker).toBeFocused();
      const up = page.getByRole("button", { name: "Move Planned today up", exact: true });
      await up.press("Enter");
      await expect(page.getByText("Saved to your account.", { exact: true })).toBeVisible();
      const first = page.locator(".content h2").first();
      await expect(first).toHaveText("Planned today");
      await page.reload();
      await expect(picker).toHaveText("Student");
      await expect(first).toHaveText("Planned today");
      await pictures("after", "Student");
      const second = await signedInTab();
      try {
        await second.goto(beta + "/my-dashboard");
        await expect(
          second.locator(".content").getByRole("combobox", { name: "Layout" })
        ).toHaveText("Student");
        await expect(second.locator(".content h2").first()).toHaveText("Planned today");
        // Refuse this write only. The real Workspace must recheck the valid session
        // and mount a fresh Dashboard that reads the unchanged order.
        await second.route(
          "**/api/flow/dash",
          (route) => route.fulfill({ status: 403, body: "Forbidden" }),
          { times: 1 }
        );
        const restored = second.waitForResponse(
          (response) =>
            response.url().endsWith("/api/flow/dash") &&
            response.ok() &&
            response.request().postDataJSON().op === "read"
        );
        await second.getByRole("button", { name: "Move Flashcards up" }).click();
        await restored;
        await expect(second.locator(".content h2").first()).toHaveText("Planned today");
      } finally {
        await second.context().close();
      }
      const result = await api("dash", "read", { expected: user.id });
      expect(result.data.version).toBeGreaterThan(1);
      expect(
        (
          await api("dash", "save", {
            expected: user.id,
            version: result.data.version - 1,
            preset: "agents",
            orders: {},
          })
        ).status
      ).toBe(409);
      expect((await api("dash", "read", { expected: user.id })).data).toEqual(result.data);
      expect(result.data.orders.student).toEqual(["today", "study", "time"]);
      expect(
        (await api("dash", "save", { expected: user.id, version: 0, preset: "agents", orders: {} }))
          .status
      ).toBe(409);
      expect((await api("dash", "read", { expected: user.id, user_id: other.id })).status).toBe(
        400
      );
      expect(
        (
          await api("dash", "save", {
            expected: user.id,
            version: result.data.version,
            preset: "student",
            orders: { student: ["code"] },
          })
        ).status
      ).toBe(400);
      const [own] = await rows`select preset from public.dash_layouts where user_id=${user.id}`;
      expect(own.preset).toBe("student");
      const [outside] = await rows`select public.flow_dash(${other.id},'read','{}') as data`;
      expect(outside.data).toEqual(before.data);
      expect((await api("dash", "read", { expected: other.id })).status).toBe(403);
    },
  },
  {
    name: "approved owners only, no browser SQL grants, undo restores the prior schema",
    async run({ rows, user, other }) {
      const undo = await Bun.file("insforge/undo/dash_layouts.sql").text();
      await rows.begin(async (tx) => {
        await tx`savepoint dash_check`;
        const [original] = await tx`select public.flow_dash(${other.id},'read','{}') as data`;
        const [base] = await tx`select public.flow_dash(${user.id},'read','{}') as data`;
        const [updated] =
          await tx`select public.flow_dash(${user.id},'save',jsonb_build_object('preset','energy','orders','{}'::jsonb,'version',${base.data.version}::int)) as data`;
        expect(updated.data.preset).toBe("energy");
        const [independent] = await tx`select public.flow_dash(${other.id},'read','{}') as data`;
        expect(independent.data).toEqual(original.data);
        expect(independent.data.preset).not.toBe("energy");
        await tx`update public.account_gate set is_active=false where user_id=${other.id}`;
        const [denied] = await tx`select public.flow_dash(${other.id},'read','{}') as data`;
        expect(denied.data.error).toBe("approval");
        const [rights] =
          await tx`select has_table_privilege('authenticated','public.dash_layouts','select') as direct,
          has_function_privilege('authenticated','public.flow_dash(uuid,text,jsonb)','execute') as rpc`;
        expect(rights).toEqual({ direct: false, rpc: false });
        await tx.unsafe(undo).simple();
        const [gone] =
          await tx`select to_regclass('public.dash_layouts') as tab, to_regprocedure('public.flow_dash(uuid,text,jsonb)') as fn`;
        expect(gone).toEqual({ tab: null, fn: null });
        await tx`rollback to savepoint dash_check`;
        const [restored] = await tx`select public.flow_dash(${user.id},'read','{}') as data`;
        expect(restored.data).toEqual(base.data);
      });
    },
  },
];
