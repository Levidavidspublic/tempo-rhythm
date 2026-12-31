import { expect } from "@playwright/test";
import { templates } from "../../apps/web/lib/dashboards/words";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "save a dashboard copy and reopen the stored layout",
    async run({ page, width, user, rows, flow, button, api }) {
      const task = "Water the seedlings " + width;
      const day = new Date().toISOString().slice(0, 10);
      // Today may already have filled both five-item checklists. The backend
      // reads tasks by ascending UUID, so give each width a stable early ID.
      const id = `00000000-0000-4000-8000-${String(width).padStart(12, "0")}`;
      await rows`insert into tasks(id,user_id,title,status,priority,do_on,created_at,updated_at)
        values(${id},${user.id},${task},'todo','medium',${day},${Date.now()},${Date.now()})`;
      await flow("today");
      await expect(page.getByText(task, { exact: true }).first()).toBeVisible();
      const name = "Garden plan " + width;
      await flow("insights");
      await expect(page.locator(".dash-board")).toContainText(task);
      await button("Next dashboard").click();
      await expect(page.locator(".dash-board")).toContainText(task);
      await button("Previous dashboard").click();
      const picker = page.getByLabel("Dashboard style");
      await picker.selectOption("arcade");
      await button("Make a copy").click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
      await button("Save dashboard").click();
      await expect(button("Delete dashboard")).toBeVisible();
      const saved = await rows`select definition from public.saved_dashboards
        where user_id=${user.id} and deleted_at is null and definition->>'name'=${name}`;
      expect(saved).toHaveLength(1);
      expect(saved[0].definition.style).toBe("arcade");
      await button("Edit").click();
      const purpose = page.getByRole("textbox", { name: "Purpose", exact: true });
      await purpose.fill("Keep the sweet peas");
      page.once("dialog", dialog => dialog.accept());
      await page.reload();
      await expect(purpose).toHaveValue("Keep the sweet peas");
      await expect(picker).toHaveValue("arcade");
      await button("Cancel").click();
      expect(saved[0].definition.blocks).toEqual(templates[0].blocks);
      await page.reload();
      for (const _template of templates) await button("Next dashboard").click();
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();

      await expect(picker).toHaveValue("arcade");

      // The first save reaches Postgres, but the reply never reaches the editor.
      const copy = "Orchard notes " + width;
      await button("Make a copy").click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill(copy);
      await page.route("**/api/flow/dashboards", async (route) => {
        const response = await route.fetch();
        expect(response.ok()).toBe(true);
        await route.abort();
      }, { times: 1 });
      await button("Save dashboard").click();
      await expect(page.getByText(/Couldn’t confirm the dashboard save/)).toBeVisible();
      await purpose.fill("Count the apple trees");
      await button("Save dashboard").click();
      await expect(button("Delete dashboard")).toBeVisible();
      const copies = await rows`select definition from public.saved_dashboards
        where user_id=${user.id} and deleted_at is null and definition->>'name'=${copy}`;
      expect(copies).toHaveLength(1);
      expect(copies[0].definition.purpose).toBe("Count the apple trees");
      expect(copies[0].definition.style).toBe("arcade");

      await flow("today");
      await flow("insights");
      for (const _template of templates) await button("Next dashboard").click();
      await expect(picker).toHaveValue("arcade");
      for (const _template of templates) await button("Previous dashboard").click();
      await picker.selectOption("night");
      await button("Add dashboard").click();
      await expect(button("Delete dashboard")).toBeVisible();
      const added = () => rows`select id from saved_dashboards where user_id=${user.id}
        and deleted_at is null and definition->>'style'='night'`;
      expect(await added()).toHaveLength(1);
      await button("Undo save").click();
      await expect.poll(added).toHaveLength(0);

      const shell = page.locator(".tf[data-tempo-flow]").first();
      const theme = await shell.getAttribute("data-zen-theme");
      try {
        await shell.evaluate(el => el.setAttribute("data-zen-theme", "dark"));
        for (const key of ["indigo", "ink", "clay", "plain", "night", "arcade"]) {
          await picker.selectOption(key);
          const background = await page.locator(".dash-board").evaluate(el => getComputedStyle(el).backgroundColor);
          expect(Math.max(...(background.match(/\d+/g) ?? []).map(Number)), key).toBeLessThan(128);
        }
      } finally {
        await shell.evaluate((el, old) => old === null
          ? el.removeAttribute("data-zen-theme") : el.setAttribute("data-zen-theme", old), theme);
      }
      for (const style of ["night", "missing", "__proto__"]) {
        const definition = { ...templates[0], name: "Garden " + style, style };
        const result = await api("dashboards", "save", { definition });
        expect(result.status).toBe(style === "night" ? 200 : 400);
        const [row] = await rows`select definition from saved_dashboards where user_id=${user.id}
          and definition->>'name'=${definition.name} and deleted_at is null`;
        if (style === "night") expect(row.definition.style).toBe(style);
        else {
          expect(result.data.error).toBe("validation");
          expect(row).toBeUndefined();
        }
      }
    },
  },
  ...["retry", "another template", "named copy", "delete", "edit"].map((action): AreaStep => ({
    name: "lost Add reply followed by " + action,
    async run({ page, flow, button, rows, user, api }) {
      await flow("insights");
      await expect(button("Add dashboard")).toBeVisible();
      // Keep these lost replies independent of earlier pending My day requests.
      if (action === "delete" || action === "edit")
        await page.getByLabel("Dashboard style").selectOption(action === "delete" ? "ink" : "clay");
      type BoardRow = { id: string; version: number; definition: { name: string } };
      const boards = () => rows<BoardRow[]>`select id, version, definition from saved_dashboards
        where user_id=${user.id} and deleted_at is null order by id`;
      const before = await boards();
      await page.route("**/api/flow/dashboards", async (route) => {
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort();
      }, { times: 1 });
      await button("Add dashboard").click();
      const retry = page.locator(".dashboards [role=alert] button");
      await expect(retry).toBeVisible();
      const committed = await boards();
      expect(committed).toHaveLength(before.length + 1);
      const original = committed.find(row => !before.some(old => old.id === row.id));
      if (!original) throw new Error("Missing committed dashboard");
      expect(original.definition.name).toBe("My day");
      if (action === "delete" || action === "edit") {
        const key = { id: original.id, version: original.version };
        const change = action === "delete"
          ? await api("dashboards", "delete", key)
          : await api("dashboards", "save", { ...key, definition: { ...original.definition, name: "Revised" } });
        expect(change.status).toBe(200);
        const changed = await boards();
        const response = page.waitForResponse("**/api/flow/dashboards");
        await button("Add dashboard").click();
        expect((await (await response).json()).error).toBe("stale");
        await expect(retry).toBeVisible();
        await button("Add dashboard").click();
        await expect(button("Delete dashboard")).toBeVisible();
        const after = await boards();
        expect(after).toHaveLength(changed.length + 1);
        expect(after).toEqual(expect.arrayContaining(changed));
        expect(after.find(row => !committed.some(old => old.id === row.id))?.definition).toEqual(original.definition);
        return;
      }
      if (action !== "named copy") {
        await retry.click();
        await expect(page.locator(".dash-switch span").first()).toHaveText(
          new RegExp(`\\b${templates.length + committed.length}$`)
        );
      }
      if (action !== "retry") {
        const habits = page.locator(".dash-strip button").filter({
          has: page.getByText("Habits", { exact: true }),
        });
        for (let i = 0; i < templates.length && !await habits.isVisible(); i++)
          await button("Next dashboard").click();
        await expect(habits).toBeVisible();
        await habits.click();
        await expect(habits).toHaveAttribute("aria-pressed", "true");
      }
      if (action === "named copy") {
        await button("Make a copy").click();
        await page.getByRole("textbox", { name: "Name", exact: true }).fill("Garden habits");
        await button("Save dashboard").click();
      } else {
        await button("Add dashboard").click();
      }
      await expect(button("Delete dashboard")).toBeVisible();
      const after = await boards();
      if (action === "retry") expect(after).toEqual(committed);
      else {
        expect(after).toHaveLength(committed.length + 1);
        expect(after).toContainEqual(original);
        expect(after.find(row => !committed.some(old => old.id === row.id))?.definition.name)
          .toBe(action === "named copy" ? "Garden habits" : "Habits");
      }
    },
  })),
];
