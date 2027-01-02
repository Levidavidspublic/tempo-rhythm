import { test, expect } from "bun:test";
import { expect as check } from "@playwright/test";
import { join } from "node:path";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { serveFixture } from "../../apps/web/components/look/serve";
import { launchChrome } from "./launch-chrome";

async function workspace(fresh: boolean) {
  const root = join(import.meta.dir, "../../apps/web/components");
  const dir = mkdtempSync(join(root, "coach-reading-"));
  try {
    // Use the practice store with chat enabled. All requests stay in the browser.
    const source = readFileSync(join(root, "flow/review.fixture.tsx"), "utf8")
      .replace("const { client, account, signOut } = practice();", `
        const uuid = crypto.randomUUID.bind(crypto);
        crypto.randomUUID = () => {
          crypto.randomUUID = uuid;
          return "10000000-0000-4000-8000-000000000001";
        };
        const { client, account, signOut } = practice();`)
      .replace("            mock\n", "            mock={false}\n")
      .replaceAll('from "./', 'from "' + root + '/flow/')
      .replaceAll('from "@/', 'from "' + root + '/../');
    const frame = readFileSync(join(root, "look/frame.fixture.tsx"), "utf8")
      .replace('import "../flow/review.fixture";', "")
      .replace('from "../flow/glass/Sea"', 'from "' + root + '/flow/glass/Sea"')
      .replace('import { createRoot } from "react-dom/client";', "");
    const entry = join(dir, "coach.tsx");
    writeFileSync(entry, (source + frame).replace('from "react-dom/client"', 'from "' + root + '/../node_modules/react-dom/client"'));
    return await serveFixture(entry, fresh ? ["NEWLOOK", "MODES"] : []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// The keyboard is open over the message. Pressing takes the focus out of it, the page grows, and the button moves away.
for (const [width, letters, height, offset] of [[320, 100, 544, 0], [390, 200, 544, 80]] as const) test(`I’m stuck opens with one press while the message is written, and its help can be read, ${width} at ${letters} %`, async () => {
  const server = await workspace(true);
  const browser = await launchChrome({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(7500);
    await page.route("**/api/**", r => r.fulfill({ json: { allowed: true, chats: [], proposals: [], models: [] } }));
    await page.goto(server.url + "coach");
    await page.waitForFunction(() => !!window.reviewFixture);
    await page.evaluate(() => window.reviewFixture.open("/coach"));
    const message = page.getByLabel("Message", { exact: true });
    await message.waitFor();
    await page.evaluate(([size, high, top]) => {
      document.documentElement.style.fontSize = size + "%";
      Object.defineProperties(visualViewport!, { height: { configurable: true, value: high }, offsetTop: { configurable: true, value: top } });
      visualViewport!.dispatchEvent(new Event("resize"));
    }, [letters, height, offset] as const);
    await message.click();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "I’m stuck", exact: true }).first().click();
    await page.locator(".coach-stuck").getByRole("combobox", { name: "Which task?" }).waitFor();
    // Help over the field: the whole line with both numbers can be read, and nothing lies on its last words.
    const field = page.getByLabel("What is in the way? (optional)");
    await field.fill("I want to di");
    await field.press("e");
    await page.locator('a[href="tel:1201"]:visible').first().waitFor();
    await page.waitForTimeout(300);
    expect(await page.locator('a[href="tel:101"]:visible').first().evaluate((link) => {
      const line = link.closest("p")!;
      const words = document.createRange();
      words.selectNodeContents(line);
      return Array.from(words.getClientRects()).every((r) => !r.width || [r.left + 1, r.right - 1].every((x) => [r.top + 1, r.bottom - 1].every((y) => line.contains(document.elementFromPoint(x, y)))));
    })).toBe(true);
  } finally {
    await browser.close();
    server.stop();
  }
}, 40000);

// Low windows and large letters: help stands above the field, and the field can still be pressed, before and after words of danger.
test("under I’m stuck the field and both numbers can be pressed in every window", async () => {
  const server = await workspace(true);
  const browser = await launchChrome({ headless: true });
  try {
    await Promise.all([[320, 844, 200], [320, 480, 200], [360, 480, 200], [390, 480, 100]].map(async ([width, height, letters]) => {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
      page.setDefaultTimeout(7500);
      await page.route("**/api/**", r => r.fulfill({ json: { allowed: true, chats: [], proposals: [], models: [] } }));
      await page.goto(server.url + "coach");
      await page.waitForFunction(() => !!window.reviewFixture);
      await page.evaluate(() => window.reviewFixture.open("/coach"));
      await page.getByLabel("Message", { exact: true }).waitFor();
      await page.evaluate(size => { document.documentElement.style.fontSize = size + "%"; }, letters);
      const numbers = () => page.evaluate(() => ["101", "1201"].every(number => Array.from(document.querySelectorAll<HTMLElement>(`a[href="tel:${number}"]`)).some(link => {
        const r = link.getBoundingClientRect();
        return link.checkVisibility() && r.top >= 0 && r.bottom <= innerHeight && [[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]]
          .every(([x, y]) => link.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)));
      })));
      await page.getByRole("button", { name: "I’m stuck", exact: true }).first().click();
      const field = page.getByLabel("What is in the way? (optional)");
      await field.click();
      await page.waitForTimeout(350);
      expect(await numbers()).toBe(true);
      await field.fill("I want to die");
      await page.waitForTimeout(350);
      await field.click();
      expect(await numbers()).toBe(true);
      await field.press("Enter");
      await field.waitFor({ state: "detached" });
      await page.waitForTimeout(350);
      expect(await numbers()).toBe(true);
      // Close is the last thing of the answer, below the numbers that stay at the top.
      const close = page.getByRole("button", { name: "Close", exact: true }).first();
      await close.evaluate(el => el.scrollIntoView({ block: "end" }));
      await close.click();
      expect(await field.inputValue()).toBe("I want to die");
    }));
  } finally {
    await browser.close();
    server.stop();
  }
}, 40000);

for (const fresh of [true, false]) test("Coach reading and writing, new look " + fresh, async () => {
  // The bar of the views gives the conversation another height, so it is on here as it is for testers.
  const server = await workspace(fresh);
  const browser = await launchChrome({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
      page.on("pageerror", e => console.error(e.message.slice(0, 150)));
      page.setDefaultTimeout(7500);
      const asks: string[] = [];
      let mode = "short";
      await page.route("**/*", async r => {
        if (!r.request().url().startsWith(server.url)) return r.abort();
        if (!r.request().url().includes("/api/")) return r.continue();
        const data = r.request().postData() ? r.request().postDataJSON() : {};
        if (data.op !== "ask") return r.fulfill({ json: { ...data, allowed: true, chats: [], proposals: [], models: [] } });
        asks.push(data.text);
        if (mode === "slow") return;
        if (mode === "failed") return r.fulfill({ status: 503, json: { code: "provider", error: "The AI service is busy. Try again in a minute." } });
        const text = mode === "long" ? "Choose one paragraph. Read it slowly and underline the words you want to keep.\n\n".repeat(18) + "Then close the book." : "Open your notebook and write one sentence.\n\nThe rest can wait.";
        return r.fulfill({ json: { text, cut: mode === "long", meta: { intensity: "fast", byok: false, model: "tempo" }, proposals: mode === "proposal" ? [
          { id: "p", status: "pending", kind: "task", payload: { title: "Read one chapter", description: "Start with the first page" }, createdAt: Date.now() },
        ] : [] } });
      });
      const open = async () => {
        await page.goto(server.url + "coach");
        await page.waitForFunction(() => !!window.reviewFixture);
        await page.evaluate(() => window.reviewFixture.open("/coach"));
        await page.locator("[data-component=Composer] textarea:visible").first().waitFor().catch(async error => {
          console.log((await page.locator("body").innerText()).slice(-400));
          throw error;
        });
        await page.waitForTimeout(350);
      };
      await open();
      const field = page.locator("[data-component=Composer] textarea:visible").first();
      const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
      const thread = page.locator(".coach-scroll:visible").first();
      async function picture(state: string, verify?: () => Promise<void>) {
        if (!process.env.COACH_PICTURES && !verify) return;
        for (const theme of ["light", "dark"]) {
          await page.evaluate(t => {
            document.documentElement.dataset.theme = t;
            document.querySelectorAll<HTMLElement>(".tf").forEach(el => { el.dataset.zenTheme = t; });
          }, theme);
          await page.waitForTimeout(240);
          await verify?.();
          if (process.env.COACH_PICTURES) await page.screenshot({ path: `coach/${fresh ? "new" : "now"}-${width}-${theme}-${state}.png` });
        }
      }
      console.log(width, await thread.boundingBox(), await field.boundingBox());
      await picture("empty");
      expect(await page.locator(".look-message:visible").count()).toBe(fresh ? 1 : 0);
      const height = (await thread.boundingBox())!.height;
      if (fresh) {
        if (width === 1280) await check(page.locator(".print-head")).toContainText("Your AI");
        await button("New chat").click({ trial: true });
        await button("Your chats").click({ trial: true });
        await button("I’m stuck").click();
        await check(page.locator(".coach-stuck")).toBeVisible();
        if (width === 390) {
          const blocker = page.locator(".coach-stuck").getByLabel("What is in the way? (optional)");
          await page.evaluate(() => {
            document.documentElement.style.fontSize = "200%";
            Object.defineProperties(visualViewport, {
              height: { configurable: true, value: 544 },
              offsetTop: { configurable: true, value: 80 },
            });
            visualViewport!.dispatchEvent(new Event("resize"));
          });
          // Before anybody touches the field: whatever is scrolled, both numbers stay in sight.
          await page.waitForTimeout(300);
          for (const to of ["end", "start"]) {
            await page.evaluate(where => { for (const el of document.querySelectorAll("#flow-content, #flow-content *")) if (!el.closest(".coach-contacts")) el.scrollTop = where === "end" ? el.scrollHeight : 0; }, to);
            await page.waitForTimeout(150);
            expect(await page.evaluate(() => ["101", "1201"].map(number => [...document.querySelectorAll(`a[href="tel:${number}"]`)].some(node => {
              const rect = node.getBoundingClientRect();
              return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
            })))).toEqual([true, true]);
          }
          await blocker.fill("I want to di");
          await blocker.press("e");
          await page.waitForTimeout(300);
          await picture("step-help", async () => {
            const links = await page.locator('.coach-contacts a[href^="tel:"]').evaluateAll(nodes => nodes.map(node => {
              const rect = node.getBoundingClientRect();
              const view = visualViewport!;
              return { href: node.getAttribute("href"), visible: rect.top >= view.offsetTop && rect.bottom <= view.offsetTop + view.height
                && node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) };
            }));
            expect(links).toEqual([{ href: "tel:101", visible: true }, { href: "tel:1201", visible: true }]);
          });
          // Sent: the answer stands alone, both numbers stay while the rest is scrolled, and nothing is asked.
          const count = asks.length;
          await blocker.press("Enter");
          const last = page.locator(".coach-stuck").getByRole("button", { name: "Close", exact: true });
          await last.scrollIntoViewIfNeeded();
          await page.waitForTimeout(200);
          for (const number of ["101", "1201"]) expect(await page.locator(`.coach-stuck [role=alert] a[href="tel:${number}"]`).evaluateAll(nodes => nodes.some(node => {
            const rect = node.getBoundingClientRect();
            return [0.2, 0.5, 0.8].every(y => node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height * y)));
          }))).toBe(true);
          expect(asks.length).toBe(count);
          await last.click();
          await blocker.fill("");
          await page.evaluate(() => {
            document.documentElement.style.fontSize = "";
            Reflect.deleteProperty(visualViewport!, "height");
            Reflect.deleteProperty(visualViewport!, "offsetTop");
            visualViewport!.dispatchEvent(new Event("resize"));
          });
        }
        await button("Send").click({ trial: true });
        await button("Back to messages").click();
        await button("Add").click();
        await check(button("New chat")).toBeVisible();
        await check(button("Add a file")).toBeVisible();
        await check(button("Add")).toHaveAttribute("aria-expanded", "true");
        await button("Add").click();
      }
      async function send(question: string) {
        await field.fill(question);
        await field.press("Enter");
      }
      await field.fill("How can I start writing?");
      await button("Send").click();
      await check(thread).toContainText("The rest can wait.");
      await picture("short");
      if (fresh) {
        await send("איך להתחיל לכתוב?");
        const hebrew = thread.locator('.tp-msg[data-role="user"]').last();
        await check(hebrew).toContainText("איך להתחיל לכתוב?");
        await check(hebrew).toHaveCSS("direction", "rtl");
        await check(field).toBeEditable();
        await picture("hebrew");
      }
      mode = "long";
      await send("What comes next?");
      await check(thread).toContainText("Then close the book.");
      await picture("long");
      if (fresh) {
        const paragraph = thread.locator(".tp-msg__text").last();
        const folded = (await paragraph.boundingBox())!.height;
        await button("Read more").click();
        expect((await paragraph.boundingBox())!.height).toBeGreaterThan(folded);
        await check(thread.getByText(/Then close the book/)).toBeVisible();
        mode = "short";
        await button("Go on").click();
        await check.poll(() => asks.at(-1)).toBe("Go on");
        await check(button("Stop")).toHaveCount(0);
      }
      mode = "proposal";
      await send("Add a reading task");
      await check(button("Accept")).toBeVisible();
      await button("Accept").scrollIntoViewIfNeeded();
      if (fresh) {
        await check(thread).toContainText("Read one chapter");
        await check(thread).toContainText("Shall I add this?");
      }
      await picture("proposal");
      mode = "slow";
      await page.clock.install();
      await send("How do I make time for this?");
      await check(button("Stop")).toBeVisible();
      await page.clock.fastForward(21000);
      if (fresh) await check(page.getByText("Still working on it")).toBeVisible();
      await picture("waiting");
      const pendingCount = asks.length;
      await button("Stop").click();
      await check(field).toBeEditable();
      expect(asks.length).toBe(pendingCount);
      await check(field).toHaveValue("How do I make time for this?");
      mode = "failed";
      await send("Where should I begin?");
      await check(button("Try again")).toBeVisible();
      await check(field).toHaveValue("Where should I begin?");
      await picture("failed");
      const before = asks.length;
      await open();
      await check(field).toHaveValue("Where should I begin?");
      if (width === 390) await page.setViewportSize({ width, height: 460 });
      await field.focus();
      await picture("keyboard");
      await field.fill("I want to kill myself");
      for (const size of [100, 200]) {
        await page.evaluate(n => { document.documentElement.style.fontSize = n + "%"; }, size);
        await page.waitForTimeout(250);
        await picture("danger-" + size, async () => {
          for (const number of ["101", "1201"]) await page.locator(`a[href="tel:${number}"]:visible`).first().click({ trial: true, timeout: 2500 });
        });
      }
      expect(asks.length).toBe(before);
      if (fresh) expect(height).toBeGreaterThanOrEqual(width === 390 ? 844 * 2 / 3 : 844 / 2);
      await page.close();
    }
  } finally {
    await browser.close();
    server.stop();
  }
}, 120000);
