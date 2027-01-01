import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";
import { closePersonMenu, openPersonMenu } from "./part-looks";

export const steps: AreaStep[] = [
  {
    name: "first feedback tap offline keeps the unfinished Study card",
    async run({ page, flow }) {
      await flow("study");
      const question = page.getByRole("textbox", { name: "Question" });
      const launch = page.locator(".feedback-launch");
      await openPersonMenu(page);
      await launch.waitFor();
      await question.fill("Where did I leave off?");
      await page.context().setOffline(true);
      try {
        await openPersonMenu(page);
        await launch.click();
        await expect(page.locator("#feedback-note")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(question).toHaveValue("Where did I leave off?");
      } finally {
        await page.context().setOffline(false);
      }
    },
  },
  {
    name: "help, offline feedback and reply",
    async run({ page, flow, rows, user, width }) {
      await flow("today");
      await openPersonMenu(page);
      await page.locator(".feedback-launch").click();
      const ui = page.locator("[data-feedback] dialog");
      const note = ui.locator("#feedback-note");
      await note.fill("I want to kill myself");
      await expect(ui.getByRole("alert")).toBeVisible();
      await expect(note).toBeFocused();
      await ui.getByText("Send", { exact: true }).click();
      await expect(ui.getByRole("alert")).toBeVisible();
      await expect(ui.getByRole("alert")).toHaveCount(1);
      await expect(ui.locator('[href="tel:101"]')).toBeFocused();
      await expect(note).toHaveValue("I want to kill myself");
      await note.fill("The date moved.");
      await ui.getByText("Add picture").click();
      await ui.locator("svg").focus();
      await page.keyboard.press("Space");
      await ui.getByText("Undo brush").click();
      await ui.getByText("Yes, send this picture").click();
      if (process.env.TEMPO_WALK_PICTURES)
        await page.screenshot({
          path: process.env.TEMPO_WALK_PICTURES + "/feedback-" + width + ".png",
        });
      await page.context().setOffline(true);
      try {
        await ui.getByText("Send", { exact: true }).click();
        await expect(ui.getByText("Try again", { exact: true })).toBeVisible();
      } finally {
        await page.context().setOffline(false);
      }
      await expect(
        ui.getByText("Undo send", { exact: true }).first(),
      ).toBeVisible();
      const reports =
        await rows`select id from part_feedback where user_id=${user.id}`;
      expect(reports).toHaveLength(1);
      await rows`update part_feedback set answer='Date fixed' where user_id=${user.id}`;
      await page.keyboard.press("Escape");
      await openPersonMenu(page);
      await page.locator(".feedback-launch").click();
      await expect(ui.getByText("Date fixed")).toBeVisible();
      await ui.getByText("Undo send").click();
      await expect(ui.getByText("Removed.")).toBeVisible();
      await page.keyboard.press("Escape");
    },
  },
  {
    name: "Coach Send and Help stay tappable",
    async run({ page, navigate, button }) {
      await navigate("coach");
      await openPersonMenu(page);
      await page.locator(".feedback-launch").waitFor();
      await closePersonMenu(page);
      await page.locator("[data-component=Composer] textarea").fill("Plan one thing");
      const hits = [];
      for (const name of ["Send", "Help is available"]) {
        hits.push(await button(name).evaluate((el) => {
          const r = el.getBoundingClientRect();
          const button = document.querySelector(".feedback-launch")!;
          const launch = button.getBoundingClientRect();
          // In the closed menu of the new look it is not drawn. The grid below proves that nothing lies on top.
          const drawn = !button.closest(".look-person[data-open=false]");
          if (drawn && launch.left < r.right && launch.right > r.left &&
              launch.top < r.bottom && launch.bottom > r.top) return 0;
          // Map a 9 by 9 grid into the circle for the round Send button.
          let count = 0;
          for (let y = -4; y <= 4; y++) {
            const span = el.getAttribute("aria-label") === "Send" ? Math.sqrt(1 - (y / 5) ** 2) : 1;
            for (let x = -4; x <= 4; x++) {
              const point = document.elementFromPoint(
                r.left + (0.5 + span * x / 10) * r.width,
                r.top + (0.5 + y / 10) * r.height,
              );
              if (el.contains(point)) count++;
            }
          }
          return count;
        }));
      }
      expect(hits, "Coach Send and Help hits: " + hits.join(", ")).toEqual([81, 81]);
      await button("Help is available").click();
      await expect(page.getByRole("alert")).toHaveCount(1);
      await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
      await expect(page.locator("[data-component=Composer] textarea")).toHaveValue("Plan one thing");
      await button("Send").click();
      await expect(page.locator('.tp-msg[data-role="assistant"]').last()).toBeVisible();
      await expect(page.locator("[data-feedback] dialog")).not.toBeVisible();
    },
  },
  {
    name: "draft survives reload",
    async run({ page, flow }) {
      await flow("today");
      const launch = page.locator(".feedback-launch");
      await openPersonMenu(page);
      await launch.click();
      await page.locator("#feedback-note").fill("Still writing");
      await page.keyboard.press("Escape");
      await page.reload();
      await openPersonMenu(page);
      await launch.click();
      await expect(page.locator("#feedback-note")).toHaveValue("Still writing");
      await page.locator("#feedback-note").fill("");
      await page.keyboard.press("Escape");
    },
  },
  {
    name: "picture includes painted list and link without their text",
    async run({ page, flow }) {
      await flow("today");
      await page.evaluate(() => {
        const row = document.createElement("li");
        row.style.cssText = "position:fixed;top:80px;left:5px;width:180px;background:rgb(24, 92, 130)";
        const link = document.createElement("a");
        link.style.background = "rgb(201, 88, 122)";
        link.textContent = "Private example";
        row.append(link);
        document.body.append(row);
      });
      await openPersonMenu(page);
      await page.locator(".feedback-launch").click();
      const ui = page.locator("[data-feedback] dialog");
      await ui.getByText("Add picture").click();
      const picture = await ui.locator("svg").innerHTML();
      expect(picture).not.toContain("Private example");
      expect(picture).toContain("#185c82");
      expect(picture).toContain("#c9587a");
    },
  },
  {
    name: "refused reports keep their words and let later reports through",
    async run({ page, flow, user, rows }) {
      await flow("today");
      await openPersonMenu(page);
      await page.locator(".feedback-launch").click();
      const ui = page.locator("[data-feedback] dialog");
      await page.evaluate((uid) => {
        // Simulate permanent refusals at the fetch boundary. Valid reports use Postgres.
        const fetchReport = window.fetch;
        window.fetch = (input, init) => {
          if (input === "/api/feedback" && typeof init?.body === "string") {
            const words = JSON.parse(init.body).report?.words;
            if (words === "Invalid example") return Promise.resolve(Response.json({}, { status: 400 }));
            if (words === "I want to kill myself")
              return Promise.resolve(Response.json({ help: true }, { status: 422 }));
          }
          return fetchReport(input, init);
        };
        for (const words of ["Invalid example", "I want to kill myself"]) {
          const id = crypto.randomUUID();
          localStorage.setItem("feedback:" + uid + ":" + id, JSON.stringify({
            id, words, page: "today", width: 390, height: 800, kind: "off",
            consent: false, picture: [], error: "none", version: words.startsWith("Invalid") ? "!" : "1"
          }));
        }
      }, user.id);
      await ui.locator("textarea").fill("Good report");
      await ui.getByText("Send", { exact: true }).click();
      await expect(ui.getByRole("alert")).toHaveCount(1);
      await expect(ui.getByText("Invalid example")).toBeVisible();
      await expect(ui.getByText("I want to kill myself")).toBeVisible();
      await expect(ui.getByText("Undo send")).toBeVisible();
      await expect(ui.getByText(/Check the report/)).toBeVisible();
      await ui.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
      await expect(ui.getByRole("alert")).toHaveCount(0);
      expect(await rows`select id from part_feedback where user_id=${user.id}`).toHaveLength(1);
      await ui.locator("textarea").fill("I could die on this hill");
      await ui.getByText("Send", { exact: true }).click();
      await ui.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
      await ui.getByText("Send", { exact: true }).click();
      await expect(ui.getByText("Undo send")).toHaveCount(2);
      await expect(ui.getByRole("alert")).toHaveCount(0);
    },
  },
];
