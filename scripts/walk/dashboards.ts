import { expect } from "@playwright/test";
import { templates } from "../../apps/web/lib/dashboards/words";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "save a dashboard copy and reopen the stored layout",
    async run({ page, width, user, rows, flow, button, api }) {
      const task = "Water the seedlings " + width;
      const day = new Date().toISOString().slice(0, 10);
      await rows`insert into tasks(user_id,title,status,priority,do_on,created_at,updated_at)
        values(${user.id},${task},'todo','medium',${day},${Date.now()},${Date.now()})`;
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
        expect((await api("dashboards", "save", { definition })).status).toBe(200);
        const [row] = await rows`select definition from saved_dashboards where user_id=${user.id}
          and definition->>'name'=${definition.name} and deleted_at is null`;
        expect(row.definition.style).toBe(style === "night" ? style : "indigo");
      }
    },
  },
];
