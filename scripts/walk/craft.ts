import { expect } from "@playwright/test";
import { screenName } from "../../apps/web/components/flow/routes";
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
      const title = "Fresh coach task " + width;
      await quick.fill(title);
      await quick.press("Enter");
      await expect(page.getByRole("checkbox", { name: title, exact: true })).toBeVisible();
      await button("Coach panel").press("Enter");
      await expect(draft).toHaveValue("Keep the draft");
      await coach.getByLabel("Which task?").click();
      await page.getByRole("option", { name: title, exact: true }).click();
      await expect(coach.getByLabel("Which task?")).toHaveText(title);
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
    async run({ page, width, flow, rows, user, button }) {
      const [old] =
        await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
      if (!old) await rows`insert into user_preferences(user_id) values(${user.id})`;
      try {
        for (const theme of ["light", "dark"]) {
          await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
          await flow("today");
          await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
          const capture = async (part: string) => {
            const folder = process.env.TEMPO_CRAFT_PICTURES;
            if (folder) {
              await page.evaluate(() => document.fonts.ready.then(() => undefined));
              await page.screenshot({ path: `${folder}/fix1-${part}-${width}-${theme}.png` });
            }
          };
          await page.waitForLoadState("networkidle");
          await capture("menu");
          for (const part of ["More", "Find"]) {
            await button(part).click();
            const layer = page.getByRole("dialog");
            await expect(layer).toBeVisible();
            await capture(part.toLowerCase());
            await page.goBack();
            await expect(layer).toBeHidden();
            await expect(page).toHaveURL(/\/today$/);
          }
          await button("Coach panel").click();
          const draft = page.getByLabel("Draft an action");
          await expect(draft).toBeVisible();
          await expect(draft).not.toHaveCSS("border-top-width", "0px");
          await expect(draft).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
          await page.waitForLoadState("networkidle");
          await capture("coach");
          await draft.fill("Keep my place");
          await draft.press("Control+b");
          if (width === 390) await page.goBack();
          else {
            await expect(button("Fold menu")).toBeVisible();
            await button("Close coach").click();
          }
          await expect(draft).toBeHidden();
          await expect(page).toHaveURL(/\/today$/);
          await button("Find").click();
          await page.getByRole("option", { name: "Coach", exact: true }).click();
          await expect(page).toHaveURL(/\/coach$/);
          await expect(draft).toHaveValue("Keep my place");
          await button("Coach panel").click();
          await expect(draft).toBeFocused();
          await expect(page.locator(".side-coach")).toBeHidden();
          await page.goBack();
          await expect(page).toHaveURL(/\/today$/);
          if (width === 390) {
            await button("Empty your head").click();
            await expect(page).toHaveURL(/\/brain-dump$/);
            await page.goBack();
            await expect(page).toHaveURL(/\/today$/);
          }
          for (const key of targets) {
            const name = screenName(key);
            if (theme === "light") {
              await page
                .locator(width === 390 ? ".topbar" : ".rail")
                .getByRole("button", {
                  name: "More",
                  exact: true,
                })
                .press("Enter");
              const list = page.locator("[role=dialog] .palette-list");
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
