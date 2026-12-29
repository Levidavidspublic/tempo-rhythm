import { expect } from "@playwright/test";
import { templates } from "../../apps/web/lib/dashboards/words";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "save a dashboard copy and reopen the stored layout",
    async run({ page, width, user, rows, flow, button }) {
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
      await button("Make a copy").click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
      await button("Save dashboard").click();
      await expect(button("Delete dashboard")).toBeVisible();
      const saved = await rows`select definition from public.saved_dashboards
        where user_id=${user.id} and deleted_at is null and definition->>'name'=${name}`;
      expect(saved).toHaveLength(1);
      await button("Edit").click();
      const purpose = page.getByRole("textbox", { name: "Purpose", exact: true });
      await purpose.fill("Keep the sweet peas");
      page.once("dialog", dialog => dialog.accept());
      await page.reload();
      await expect(purpose).toHaveValue("Keep the sweet peas");
      await button("Cancel").click();
      expect(saved[0].definition.blocks).toEqual(templates[0].blocks);
      await page.reload();
      for (const _template of templates) await button("Next dashboard").click();
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();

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
    },
  },
];
