// Additional signed-in steps for the local tempo-walk fixture. No external model or provider.
// From the root with the usual local walk ports, run through ../heavy:
// TEMPO_WALK_AREAS=craft bun -e 'const {steps}=await import("./apps/web/components/flow/glass/repair.walk"); (await import("./scripts/walk/craft")).steps.unshift(...steps); await import("./scripts/tempo-walk")'
import { errors, expect, type Locator, type Page, type Route } from "@playwright/test";
import { LINES } from "../../../lib/ai/dose-lines";

type Walk = { page: Page; width: number; flow: (path: string) => Promise<void> };
type Step = { name: string; run: (walk: Walk) => Promise<void> };

async function dismissSheet(page: Page, via: "Escape" | "Close" = "Escape") {
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeInViewport();
  await page.waitForTimeout(500);
  if (via === "Escape") await page.keyboard.press("Escape");
  else await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  // Check after the portal parent has resumed its normal layout.
  await page.waitForTimeout(500);
}

/** Takes words of danger back: the card first, it can stand in front of the field. */
async function clearHelp(page: Page, box: Locator) {
  const close = page.getByRole("alert").getByRole("button", { name: "Close", exact: true });
  if (await close.count()) await close.first().click();
  await box.fill("");
  // Next announces routes in an alert of its own, outside the workspace.
  await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
}

export const steps: Step[] = [
  {
    name: "Sheet headings and Close paint above the workspace",
    async run({ page, flow, width }) {
      const original = page.viewportSize()!;
      const faults: string[] = [];
      const task = "Read a chapter " + width;
      const help = ["coach", "calendar", "brain-dump", "today", "notes", "habits"];
      await flow("tasks");
      const field = page.getByLabel("Quick add", { exact: true });
      await field.fill(task);
      await field.press("Enter");
      await expect(field).toHaveValue("");
      try {
        for (const size of width === 390 ? [390, 768] : [1024, 1280]) {
          await page.setViewportSize({ width: size, height: 844 });
          for (const screen of [...help, "capture", "find", "task"]) {
            await flow(help.includes(screen) ? screen : "tasks");
            if (screen === "find") await page.keyboard.press("ControlOrMeta+k");
            else {
              const name = screen === "capture" ? "Empty my head" : screen === "task" ? task : "How this works";
              await page.getByRole("button", { name, exact: true }).first().click();
            }
            const sheet = page.getByRole("dialog");
            const title = sheet.getByRole("heading").first();
            const close = sheet.getByRole("button", { name: "Close", exact: true });
            await expect(title).toBeVisible();
            await expect(close).toBeVisible();
            await sheet.evaluate(async node => {
              await Promise.allSettled(node.getAnimations().map(animation => animation.finished));
            });
            // Modal pointer blocking can make a covered button clickable. Include
            // the inactive bars in hit testing without changing their paint order.
            const bars = await page.addStyleTag({
              content: ".tf :is(.topbar,.rail,.dock,.side-coach) { pointer-events: auto !important }",
            });
            try {
              for (const control of [title, close]) {
                await expect(control).toBeInViewport({ ratio: 1 });
                const clear = await control.evaluate(el => {
                  const dialog = el.closest('[role="dialog"]')!;
                  const r = el.getBoundingClientRect();
                  const points = [[.5, .5], [.05, .05], [.95, .05], [.05, .95], [.95, .95]];
                  return points.every(([x, y]) =>
                    dialog.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))
                  );
                });
                if (!clear) faults.push([size, screen, control === title ? "heading" : "Close"].join("/"));
              }
            } finally {
              await bars.evaluate(node => node.parentNode?.removeChild(node));
            }
            await close.click();
            await expect(sheet).toHaveCount(0);
          }
        }
      } finally {
        await page.setViewportSize(original);
      }
      expect(faults).toEqual([]);
    },
  },
  {
    name: "Glass shows the whole date beside a working feeling control",
    async run({ page, flow, width }) {
      await flow("today");
      await expect(page.locator(".day-slot button").first()).toBeVisible();
      const date = page.locator(".page-head time");
      const size = page.viewportSize();
      const lines = () => date.evaluate((time) => {
        const range = document.createRange();
        range.selectNodeContents(time);
        return new Set(Array.from(range.getClientRects(), (rect) => rect.top)).size;
      });
      expect(await lines()).toBe(1);
      if (width === 390 && size) {
        try {
          await page.setViewportSize({ ...size, width: 430 });
          expect(await lines()).toBe(1);
        } finally {
          await page.setViewportSize(size);
        }
      }
    },
  },
  {
    name: "Glass phone header fits Find, More, account and display controls on one row",
    async run({ page, flow, width }) {
      await flow("today");
      if (width > 640) return;
      const header = page.locator(".topbar");
      await expect(header.getByRole("button", { name: "Find" })).toBeVisible();
      await expect(header.getByRole("button", { name: "More" })).toBeVisible();
      const buttons = header.getByRole("button");
      await expect(buttons).toHaveCount(5);
      for (const name of ["Find", "More", "Profile", "Sound", "Night"]) {
        const button = header.getByRole("button", { name, exact: true });
        await expect(button).toBeInViewport({ ratio: 1 });
        await button.click({ trial: true });
      }
      const bounds = await buttons.evaluateAll(items => items.map(item => {
        const { left, right, top, bottom } = item.getBoundingClientRect();
        return { left, right, top, bottom };
      }));
      expect(Math.max(...bounds.map(b => b.top))).toBeLessThan(Math.min(...bounds.map(b => b.bottom)));
      bounds.sort((a, b) => a.left - b.left);
      for (let i = 1; i < bounds.length; i++) expect(bounds[i].left).toBeGreaterThanOrEqual(bounds[i-1].right);
      await header.locator(".avatar").click();
      const exit = header.getByRole("button", { name: "Sign out", exact: true });
      await expect(exit).toBeInViewport({ ratio: 1 });
      await exit.click({ trial: true });
      await page.keyboard.press("Escape");
    },
  },
  {
    name: "Invite beta serves all portraits and returns keyboard focus after choosing",
    async run({ page, flow }) {
      await flow("coach");
      const choose = page.getByRole("button", { name: /^Choose a portrait/ });
      await choose.locator("img").evaluate((img) => (img as HTMLImageElement).decode());
      await choose.press("Enter");
      const faces = page.locator(".print-folk img");
      await expect(faces).toHaveCount(12);
      for (const face of await faces.all()) {
        await face.scrollIntoViewIfNeeded();
        await face.evaluate((img) => (img as HTMLImageElement).decode());
      }
      await page.getByRole("button", { name: "Nilo", exact: true }).press("Enter");
      await expect(choose).toBeFocused();
      await choose.locator("img").evaluate((img) => (img as HTMLImageElement).decode());
    },
  },
  {
    name: "A five-line draft leaves Send inside the phone panel and survives reload",
    async run({ page, flow, width }) {
      const size = page.viewportSize();
      const box = page.locator("[data-component=Composer] textarea");
      try {
        if (width === 390) await page.setViewportSize({ width: 320, height: 640 });
        await flow("coach");
        const draft = "One\nTwo\nThree\nFour\nFive";
        await box.fill(draft);
        await page.reload();
        await expect(box).toHaveValue(draft);
        const send = page.getByRole("button", { name: "Send", exact: true });
        await expect(send).toBeInViewport({ ratio: 1 });
        expect(await send.evaluate((button) => {
          const r = button.getBoundingClientRect();
          const panel = button.closest(".coach-space")!.getBoundingClientRect();
          return r.bottom <= panel.bottom && button.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2));
        })).toBe(true);
      } finally {
        if (await box.isEditable()) await box.fill("");
        if (size) await page.setViewportSize(size);
      }
    },
  },
  {
    name: "Coach stays visible and returns focus after Help and How this works close",
    async run({ page, flow }) {
      await flow("coach");
      const box = page.locator("[data-component=Composer] textarea");
      const help = page.getByRole("button", { name: "Help is available", exact: true });
      // Exercise the settled panel too. Typing temporarily turns off its lens.
      await expect(page.locator("#flow-content")).toHaveCSS("transform", "none");
      for (const trigger of [help, page.getByRole("button", { name: "How this works", exact: true })]) {
        for (const close of ["Escape", "Close"]) {
          await trigger.click();
          const sheet = page.getByRole("dialog");
          await expect(sheet).toBeInViewport();
          if (close === "Escape") await page.keyboard.press("Escape");
          else await sheet.getByRole("button", { name: "Close", exact: true }).click();
          await expect(sheet).toHaveCount(0);
          await expect(box).toBeVisible();
          await expect(help).toBeVisible();
          await expect(trigger).toBeFocused();
        }
      }
    },
  },
  {
    name: "Short Coach chats stay visible after Escape then Close on settled Help",
    async run({ page, flow, width }) {
      const original = page.viewportSize()!;
      const sizes = width === 390
        ? [{ width: 375, height: 553 }, { width: 844, height: 390 }]
        : [{ width, height: 600 }, { width, height: 480 }];
      const box = page.locator("[data-component=Composer] textarea");
      const help = page.getByRole("button", { name: "Help is available", exact: true });
      const messages = page.locator(".tp-msg .tp-msg__text");
      try {
        for (const size of sizes) {
          await page.setViewportSize(size);
          await flow("coach");
          await page.getByRole("button", { name: "New chat", exact: true }).click();
          await expect(messages).toHaveCount(0);
          for (const [i, text] of ["First words", "Second message"].entries()) {
            await box.fill(text);
            await page.getByRole("button", { name: "Send", exact: true }).click();
            await expect(messages).toHaveCount(2 * (i + 1));
          }
          // Closing immediately or while typing masks the collapsed layout.
          await page.waitForTimeout(3000);
          for (const via of ["Escape", "Close"] as const) {
            await help.click();
            await dismissSheet(page, via);
            await expect(box).toBeVisible();
            await expect(help).toBeVisible();
            await expect(messages).toHaveCount(4);
            for (const message of await messages.all()) await expect(message).toBeVisible();
          }
        }
      } finally {
        await page.setViewportSize(original);
      }
    },
  },
  {
    name: "Coach stays visible after closing Help during a draft warning",
    async run({ page, flow }) {
      await flow("coach");
      const box = page.locator("[data-component=Composer] textarea");
      const help = page.getByRole("button", { name: "Help is available", exact: true });
      await box.fill("Remind me at 8 to water the plants.");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      const keep = page.getByRole("button", { name: "Keep as a task" }).last();
      await expect(keep).toBeVisible();
      const draft = "Unsent draft";
      await box.fill(draft);
      // Let the typing pause end, then open Help partway through the four-second warning.
      await page.waitForTimeout(2500);
      await keep.click();
      await page.waitForTimeout(1500);
      await expect(page.locator(".coach-draft-warning")).toBeVisible();
      await help.click();
      await dismissSheet(page);
      await expect(keep).toBeVisible();
      await expect(help).toBeInViewport();
      await expect(box).toBeInViewport();
      await expect(box).toHaveValue(draft);
      await box.fill("");
    },
  },
  {
    name: "Coach stays visible after closing Find over a settled expanded checklist",
    async run({ page, flow }) {
      const original = page.viewportSize()!;
      try {
        for (const size of [original, { width: original.width, height: 400 }]) {
          await page.setViewportSize(size);
          await flow("coach");
          const box = page.locator("[data-component=Composer] textarea");
          const draft = "One\nTwo\nThree";
          await box.fill(draft);
          for (const name of ["Add", "Make a checklist", "Open it big"]) {
            await page.getByRole("button", { name, exact: true }).click();
          }
          // Opening Find during the arrival animation masks a collapsed Coach panel.
          await page.waitForTimeout(3000);
          const collapse = page.getByRole("button", { name: "Collapse", exact: true });
          await expect(collapse).toBeInViewport();
          await page.keyboard.press("Control+k");
          await dismissSheet(page);
          await expect(collapse).toBeInViewport();
          if (size.height <= 600) {
            await page.getByRole("button", { name: "Help is available", exact: true }).press("Enter");
            await dismissSheet(page, "Close");
            expect((await collapse.boundingBox())?.y).toBeGreaterThanOrEqual(0);
            await expect(collapse).toBeInViewport({ ratio: 1 });
          }
          await collapse.click();
          if (size.height <= 600) await box.scrollIntoViewIfNeeded();
          await expect(page.getByRole("button", { name: "Help is available", exact: true })).toBeInViewport();
          await expect(box).toBeInViewport();
          await expect(box).toHaveValue(draft);
          await box.fill("");
        }
      } finally {
        await page.setViewportSize(original);
      }
    },
  },
  {
    name: "Help stays still and reachable over the draft, and one Close restores typing",
    async run({ page, flow }) {
      await flow("coach");
      const box = page.locator("[data-component=Composer] textarea");
      const line = "Bring the red notebook";
      await box.fill(line);
      await page.getByRole("button", { name: "Help is available", exact: true }).click();
      const help = page.getByRole("alert").filter({ hasText: "Help is available" });
      await expect(help).toHaveCount(1);
      for (const phone of ["101", "1201"]) {
        const link = help.locator(`a[href="tel:${phone}"]`);
        await expect(link).toBeInViewport({ ratio: 1 });
        await link.click({ trial: true });
      }
      expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === "running").length)).toBe(0);
      await help.getByRole("button", { name: "Close", exact: true }).click();
      await expect(help).toHaveCount(0);
      await expect(box).toHaveValue(line);
      await box.press("End");
      await box.press("Period");
      await expect(box).toHaveValue(line + ".");
      await box.fill("");
    },
  },
  {
    name: "The stuck field keeps both help numbers above the composer while typing",
    async run({ page, flow }) {
      await flow("coach");
      await page.getByRole("button", { name: "New chat", exact: true }).click();
      await page.getByRole("button", { name: "I’m stuck", exact: true }).click();
      const field = page.getByLabel("What is in the way? (optional)");
      const words = "I took too many pills";
      await field.fill(words);
      const coach = page.locator(".coach-space").filter({ has: field });
      const help = coach.locator(".coach-contacts").getByRole("alert");
      await expect(help).toHaveCount(1);
      await expect(coach.getByRole("alert")).toHaveCount(1);
      const composer = coach.locator('[data-component="Composer"]');
      await expect(composer).toBeVisible();
      await expect(field).toBeFocused();
      for (const number of ["101", "1201"]) {
        const link = help.locator(`a[href="tel:${number}"]`);
        await expect(link).toBeInViewport({ ratio: 1 });
        expect(await link.evaluate(node => node.getBoundingClientRect().bottom))
          .toBeLessThanOrEqual(await composer.evaluate(node => node.getBoundingClientRect().top));
        await link.click({ trial: true });
      }
      const close = help.getByRole("button", { name: "Close", exact: true });
      await expect(close).toHaveCount(1);
      await close.click();
      await expect(help).toHaveCount(0);
      await expect(field).toHaveValue(words);
      await expect(field).toBeFocused();
      await field.fill("");
      await page.getByRole("button", { name: "Back to messages", exact: true }).click();
    },
  },
  {
    name: "Glass keeps task tabs on one padded scrolling row",
    async run({ page, flow }) {
      await flow("tasks");
      const buttons = page.locator(".segmented").first().getByRole("button");
      await expect(buttons).toHaveCount(5);
      const positions = await buttons.evaluateAll(items => items.map(button => ({
        top: button.getBoundingClientRect().top,
        padding: Number.parseFloat(getComputedStyle(button).paddingInlineStart),
      })));
      expect(new Set(positions.map(item => item.top)).size).toBe(1);
      expect(Math.min(...positions.map(item => item.padding))).toBeGreaterThanOrEqual(12);
    },
  },
  {
    name: "The provider menu offers no choice that the Coach would not follow",
    async run({ page, flow }) {
      await flow("coach");
      const draft = page.locator("[data-component=Composer] textarea");
      await draft.fill("Keep these words");
      await page.locator(".print-head > button").nth(1).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByLabel("Find a provider or saved model")).toBeVisible();
      // The Coach answers as "Who answers?" says. A picker here would promise something else.
      await expect(sheet.getByRole("combobox")).toHaveCount(0);
      await sheet.getByRole("button", { name: "Choose who answers", exact: true }).click();
      await expect(page).toHaveURL(/\/settings\/ai-keys$/);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await flow("coach");
      await expect(draft).toHaveValue("Keep these words");
      await draft.fill("");
    },
  },
  {
    // Build once without NEXT_PUBLIC_TEMPO_DEVICE_VOICE and once with 1. Any other value is off as well.
    name: "The only microphone of the Coach stands under Add, and only with its switch on",
    async run({ page, flow }) {
      const on = process.env.NEXT_PUBLIC_TEMPO_DEVICE_VOICE === "1";
      await flow("coach");
      await page.evaluate(() => {
        class Recognition {
          static async available() { return "available"; }
          get processLocally() { return true; }
          set processLocally(_value: boolean) {}
          onstart?: () => void;
          onresult!: (event: unknown) => void;
          start() {
            this.onstart?.();
            Object.assign(window, { say: (words: string) => this.onresult({ results: [Object.assign([{ transcript: words }], { isFinal: true })] }) });
          }
          stop() {}
          abort() {}
        }
        Object.defineProperty(window, "SpeechRecognition", { value: Recognition, configurable: true });
      });
      const microphones = page.getByRole("button", { name: /talk|dictat|microphone/i });
      const box = page.locator("[data-component=Composer] textarea");
      await box.fill("");
      await expect(page.locator(".print-head")).toBeVisible();
      await expect(microphones).toHaveCount(0);
      await page.getByRole("button", { name: "Add", exact: true }).click();
      // The look's own tools stay beside it.
      await expect(page.getByRole("button", { name: "Make a checklist", exact: true })).toBeVisible();
      if (!on) {
        // The control is loaded after Add has opened. Watch for it, one look at once would miss it.
        const appeared = await microphones.first().waitFor({ state: "visible", timeout: 1500 }).then(() => true, error => {
          if (error instanceof errors.TimeoutError) return false;
          throw error;
        });
        expect(appeared).toBe(false);
        return expect(page.getByRole("button", { name: "Make a checklist", exact: true })).toBeVisible();
      }
      await expect(microphones).toHaveText(["Dictate a sentence"]);
      await microphones.click();
      await expect(page.getByText(/Listening on this device/)).toBeVisible();
      const words = "home ".repeat(400) + "I took too many pills";
      await page.evaluate(words => (window as unknown as { say: (words: string) => void }).say(words), words);
      await expect(box).toHaveValue(words);
      const help = page.getByRole("alert").filter({ has: page.locator('a[href="tel:101"]') });
      await expect(help.first()).toBeVisible();
      await clearHelp(page, box);
    },
  },
  {
    name: "A pointer reaches 101 and 1201, in the small row and in the help card",
    async run({ page, flow, width }) {
      const original = page.viewportSize()!;
      const faults: string[] = [];
      try {
        for (const path of ["coach", "today"]) {
          await flow(path);
          const box = path === "coach" ? page.locator("[data-component=Composer] textarea") : page.getByLabel("Quick add", { exact: true });
          await page.evaluate(() => {
            const presses = { on: true, hits: [] as string[] };
            Object.assign(window, { presses });
            // Count each press, and let none of them lead away.
            document.addEventListener("click", event => {
              if (!presses.on) return;
              const target = event.target as Element;
              presses.hits.push(target.closest('a[href^="tel:"]')?.getAttribute("href") ?? "missed: " + target.closest("button,a,input,textarea,section")?.textContent?.slice(0, 20));
              event.preventDefault();
              event.stopPropagation();
            }, true);
          });
          for (const words of ["Buy bread", "I took too many pills"]) {
            await box.fill(words);
            // 420 is what a phone leaves beside its keyboard.
            for (const height of width === 390 ? [844, 420] : [900]) for (const theme of ["light", "dark"]) for (const text of [100, 200]) {
              await page.setViewportSize({ width, height });
              await page.evaluate(({ theme, text }) => {
                document.documentElement.setAttribute("data-theme", theme);
                document.querySelector(".tf")!.setAttribute("data-zen-theme", theme);
                document.documentElement.style.fontSize = text + "%";
              }, { theme, text });
              const label = [path, words, height, theme, text].join(" / ");
              for (const number of ["101", "1201"]) for (const [x, y] of [[.5, .5], [.12, .2], [.88, .8]]) {
                // The card takes the focus with its links. The small row belongs to the field, and steps aside after a press.
                if (await box.isVisible() && await box.isEditable()) await box.focus();
                const spot = await page.evaluate(async number => {
                  const find = () => [...document.querySelectorAll(`a[href="tel:${number}"]`)].map(link => ({ link, r: link.getBoundingClientRect() })).find(({ link, r }) =>
                    // The card can stand half under a bar while the small row shows both numbers.
                    link.checkVisibility() && r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
                    link.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)))?.r;
                  let last = "";
                  for (let i = 0; i < 20; i++) {
                    await new Promise(done => setTimeout(done, 60));
                    const now = find(), place = now ? [now.left, now.top].join() : "";
                    if (now && place === last) return { left: now.left, top: now.top, width: now.width, height: now.height };
                    last = place;
                  }
                  return null;
                }, number);
                if (!spot) { faults.push(`${label} / ${number} is nowhere on top`); continue; }
                await page.evaluate(() => { (window as unknown as { presses: { hits: string[] } }).presses.hits.length = 0; });
                await page.mouse.click(spot.left + spot.width * x, spot.top + spot.height * y);
                const hits = await page.evaluate(() => (window as unknown as { presses: { hits: string[] } }).presses.hits);
                if (hits.join() !== "tel:" + number) faults.push(`${label} / ${number} at ${x},${y}: ${hits.join() || "nothing"}`);
              }
            }
          }
          await page.evaluate(() => {
            (window as unknown as { presses: { on: boolean } }).presses.on = false;
            document.documentElement.style.fontSize = "";
            document.documentElement.removeAttribute("data-theme");
          });
          await page.setViewportSize(original);
          await clearHelp(page, box);
        }
      } finally {
        await page.setViewportSize(original);
      }
      if (faults.length) console.log(faults.join("\n"));
      expect(faults).toEqual([]);
    },
  },
  {
    name: "Short Coach windows scroll through all six messages and emergency links",
    async run({ page, flow, width }) {
      const original = page.viewportSize()!;
      // The local provider doesn't produce the emergency reply.
      let asks = 0;
      const reply = async (route: Route) => {
        if (route.request().postDataJSON()?.op !== "ask" || ++asks !== 3) return route.fallback();
        // Ask for one JSON result so the scripted emergency replaces the
        // final answer, not a preview in the normal NDJSON stream.
        const response = await route.fetch({
          headers: { ...route.request().headers(), accept: "application/json", "accept-encoding": "identity" },
        });
        expect(response.ok()).toBe(true);
        const result = await response.json();
        expect(typeof result.text).toBe("string");
        await route.fulfill({ response, json: { ...result, text: LINES.emergency[0] } });
      };
      await page.route("**/api/chat", reply);
      try {
        await page.setViewportSize(width === 390 ? { width: 375, height: 553 } : { width, height: 600 });
        await flow("coach");
        await page.getByRole("button", { name: "New chat", exact: true }).click();
        const messages = page.locator(".tp-msg .tp-msg__text");
        await expect(messages).toHaveCount(0);
        for (const [i, text] of ["First words", "Second message", "Third message"].entries()) {
          await page.locator("[data-component=Composer] textarea").fill(text);
          await page.getByRole("button", { name: "Send", exact: true }).click();
          await expect(messages).toHaveCount(2 * (i + 1));
        }
        const links = page.locator(".tp-msg").last().locator('a[href^="tel:"]');
        for (const phone of ["101", "1201"]) {
          await expect(page.locator(".tp-msg").last().locator(`a[href="tel:${phone}"]`).first()).toBeVisible();
        }
        for (const item of [...await messages.all(), ...await links.all()]) {
          await item.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
          await expect.poll(() => item.evaluate(node => {
            const rect = node.getBoundingClientRect();
            return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
          })).toBe(true);
        }
      } finally {
        await page.unroute("**/api/chat", reply);
        await page.setViewportSize(original);
      }
    },
  },
];

// Exercise the real signed-in screens with the same fixtures, time limits and
// prerequisites as their full area walks. For this group use the command above
// with ...await glassRegressions("screens") in place of ...steps and import
// that function. Run "today" and "self" separately for fresh planning data.
export async function glassRegressions(group: "screens" | "today" | "self") {
  const cases = [
    ["coach", /^open help without sending a message$/],
    ["calendar", /^five views,/],
    ["parts", /^every control is a part$/],
    ["pages", /^Return to list$/],
    ["habits", /^(amounts, timer|focus: (start,|the linked|only a yes))/],
    ["today", /^(drag and reload|a drag across noon)/],
    ["self", /^(paste 5,000 lines|one fact of a small and a very long list)$/],
  ] as const;
  const result: (Step & { needs?: string[] })[] = [];
  for (const [area, match] of cases) {
    if ((area === "today" || area === "self" ? area : "screens") !== group) continue;
    const { steps: source }: { steps: typeof result } = await import(
      "../../../../../scripts/walk/" + area
    );
    const add = (name: string) => {
      if (result.some(step => step.name === name)) return;
      const step = source.find(candidate => candidate.name === name);
      if (!step) throw Error("Missing step " + name);
      step.needs?.forEach(add);
      result.push(step);
    };
    const selected = source.filter(step => match.test(step.name));
    expect(selected.length).toBe(area === "habits" ? 4 : area === "self" || area === "today" ? 2 : 1);
    for (const step of selected) add(step.name);
  }
  return result;
}
