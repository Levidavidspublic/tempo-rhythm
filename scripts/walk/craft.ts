import { expect } from "@playwright/test";
import { routes } from "../../apps/web/components/flow/routes";
import type { AreaStep } from "../tempo-walk";

const targets = [
  "tasks",
  "notes",
  "calendar",
  "today",
  "coach",
  "chat",
  "jobs",
  "rooms",
  "needsYou",
  "agentMap",
] as const;

export const steps: AreaStep[] = [
  {
    name: "coach keeps the draft beside the task list",
    async run({ page, width, flow, button }) {
      await flow("tasks");
      const quick = page.getByLabel("Quick add");
      await quick.fill("Keep the page");
      const coach = page.locator(".side-coach");
      await button("Coach panel").click();
      const draft = coach.getByLabel("Draft an action");
      await draft.fill("Keep the draft");
      if (width === 1280) await quick.fill("Still usable");
      else await expect(quick).toBeHidden();
      await button("Close coach").click();
      await expect(quick).toHaveValue(width === 1280 ? "Still usable" : "Keep the page");
      await quick.fill("");
      await button("Coach panel").press("Enter");
      await expect(draft).toHaveValue("Keep the draft");
      await draft.press("Escape");
      await expect(coach).toBeHidden();
      await expect(button("Coach panel")).toBeFocused();
      if (width === 1280) {
        await button("Fold menu").press("Enter");
        await page.reload();
        await button("Expand menu").press("Enter");
        await expect(button("Fold menu")).toBeVisible();
      }
    },
  },
  {
    name: "More and Find open ten destinations with the keyboard",
    async run({ page, width, flow, rows, user }) {
      const [old] =
        await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
      if (!old) await rows`insert into user_preferences(user_id) values(${user.id})`;
      try {
        for (const theme of ["light", "dark"]) {
          await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
          await flow("today");
          await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
          for (const key of targets) {
            const name = routes[key].en;
            if (theme === "light") {
              await page
                .locator(width === 390 ? ".dock" : ".rail")
                .getByRole("button", {
                  name: width === 390 ? "More" : routes.command.en,
                  exact: true,
                })
                .press("Enter");
              const list = page.locator(".palette-list");
              await expect(list.getByText("Private mailbox", { exact: true })).toBeVisible();
              await expect(list.getByText("Updates", { exact: true })).toBeVisible();
              await list.getByRole("button", { name, exact: true }).press("Enter");
            } else {
              await page.keyboard.press("Control+k");
              const input = page.locator("[cmdk-input]");
              await expect(input).toBeFocused();
              await input.fill(name);
              await expect(page.getByRole("option", { name, exact: true })).toHaveAttribute(
                "aria-selected",
                "true"
              );
              await input.press("Enter");
            }
            await expect(page.locator(".page-head h1")).toHaveText(name);
            await page.locator(".content > fieldset").waitFor();
            if (key === "rooms") {
              // Wait for the room list and its links before leaving this client-side route.
              await page.locator('[data-component="RoomList"] :is([data-component="RoomRows"], .tp-empty)').waitFor();
              await page.waitForLoadState("networkidle");
            }
            const count = await page.locator('[data-slot="card"] [data-slot="card"]').count();
            console.log("craft", width, theme, key, "nested cards", count);
            expect(count).toBe(0);
            expect(
              await page.evaluate(
                () =>
                  document.documentElement.scrollWidth <= innerWidth &&
                  [...document.querySelectorAll(".content, .rail, .dock")].every(
                    (el) => el.scrollWidth <= el.clientWidth + 1
                  )
              )
            ).toBe(true);
          }
        }
      } finally {
        await rows`update user_preferences set theme=${old?.theme ?? "system"} where user_id=${user.id}`;
      }
    },
  },
];
