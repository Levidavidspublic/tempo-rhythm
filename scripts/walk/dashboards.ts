import { expect } from "@playwright/test";
import { templates } from "../../apps/web/lib/dashboards/words";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "save a dashboard copy and reopen the stored layout",
    async run({ page, width, user, rows, flow, button }) {
      const name = "Garden plan " + width;
      await flow("insights");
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
    },
  },
];
