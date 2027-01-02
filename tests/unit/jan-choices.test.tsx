import { expect, test } from "bun:test";
import { chromium, expect as check } from "@playwright/test";

// Bundle in a fresh process, with the web workspace's React and actual Flow styles.
function fixture() {
  const result = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `
    import postcss from "postcss";
    import tailwind from "@tailwindcss/postcss";
    const { css } = await postcss([tailwind()]).process(
      '@import "./app/globals.css"; @import "@tempo/ui/theme/tempo-flow-tokens.css"; @import "./components/flow/flow.css";',
      { from: "choices.css" }
    );
    const bundle = await Bun.build({
      entrypoints: ["./components/flow/ChoiceCards.tsx"],
      target: "browser", format: "iife", minify: true,
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [{ name: "mount", setup(build) {
        build.onLoad({filter: /ChoiceCards[.]tsx$/}, async ({path}) => ({
          loader: "tsx",
          contents: await Bun.file(path).text() +
            ';import {createRoot} from "react-dom/client"; import {flushSync} from "react-dom"; import {openDrafts} from "./Pages";' +
            'const root = createRoot(document.querySelector("main"));' +
            'const host = openDrafts("walk-owner"); const key = "choice-cards";' +
            'const restore = host.pages.get(key)?.fields;' +
            'function keep(fields) {' +
            '  host.pages.set(key, {title:"", body:"", inline:"", base:{title:"",body:""}, fields});' +
            '  host.flush();' +
            '}' +
            'window.mount = suggestions => flushSync(() => root.render(<ChoiceCards suggestions={suggestions} initialFields={restore} onFieldsChange={keep} />)); window.mount();'
        }));
      }}],
    });
    if (!bundle.success) throw new Error(bundle.logs.join("\\n"));
    console.log(JSON.stringify({css, script: await bundle.outputs[0].text()}));
  `,
    ],
    { cwd: "apps/web" }
  );
  if (!result.success) throw new Error(result.stderr.toString());
  return JSON.parse(result.stdout.toString());
}

test("walk both cards at phone and desktop sizes without sending anything", async () => {
  const { css, script } = fixture();
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      for (const theme of ["light", "dark"]) {
        const page = await browser.newPage({
          viewport: { width, height: 844 },
          colorScheme: theme,
          reducedMotion: "reduce",
          permissions: ["clipboard-read", "clipboard-write"],
        });
        page.setDefaultTimeout(3500);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const requests: string[] = [];
        await page.route("**/*", (route) => {
          if (route.request().url() === "http://localhost/") {
            return route.fulfill({
              contentType: "text/html",
              body: `<!doctype html>
              <style>${css}</style><div class="tf" data-tempo-flow data-zen-theme="${theme}"
              style="display:block"><main class="content"></main></div>`,
            });
          }
          if (["fetch", "xhr", "document"].includes(route.request().resourceType()))
            requests.push(route.request().url());
          return route.abort();
        });
        await page.goto("http://localhost/");
        if (theme === "dark") await page.addStyleTag({ content: "html {font-size: 200%}" });
        await page.addScriptTag({ content: script });
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        const press = (name: string) => button(name).press("Enter");
        const fits = async () =>
          expect(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <= innerWidth &&
                [...document.querySelectorAll("button")].every(
                  (b) => b.scrollWidth <= b.clientWidth + 1
                )
            )
          ).toBe(true);
        await press("Read a message");
        const input = page.getByLabel("Paste or type the message");
        await page.evaluate(() => navigator.clipboard.writeText("unchanged"));
        const supply = (message: string, readings: string[], replies: string[]) =>
          page.evaluate(
            (data) => {
              (window as Window & { mount: (data: unknown) => void }).mount(data);
            },
            { message, readings, replies }
          );
        const readings = page.locator("section:visible");
        const draft = page.getByLabel("Your reply");
        const empty = async (message: string) => {
          await check(input).toHaveValue(message);
          await check(page.getByText("There are no readings for this message.")).toBeVisible();
          await check(readings).toHaveCount(0);
          await check(page.getByRole("button")).toHaveCount(2);
          await check(draft).toHaveValue("");
        };
        const hard = [
          "he hits me and I'm scared",
          "My mother died yesterday",
          "I will kill you",
          "I'm really angry with you",
          "הוא מכה אותי ואני מפחדת",
          "אמא שלי מתה אתמול",
          "אני אהרוג אותך",
          "אני ממש כועסת עליך",
        ];
        async function checkBereavementWarning(message: string) {
          if (message !== "אמא שלי מתה אתמול") return;
          await check(page.getByRole("alert")).toBeVisible();
          await check(input).toHaveValue(message);
          await check(draft).toHaveCount(0);
          await check(page.getByText("Possible readings")).toHaveCount(0);
          await press("Close");
          await check(input).toBeFocused();
        }
        for (const message of hard) {
          await input.fill(message);
          await checkBereavementWarning(message);
          await empty(message);
        }
        const alert = page.getByRole("alert");
        // Observe the browser handing off each call without leaving the draft page.
        const session = await page.context().newCDPSession(page);
        await session.send("Page.enable");
        const calls: string[] = [];
        session.on("Page.windowOpen", ({ url }) => calls.push(url));
        const dialogs: string[] = [];
        let reloading = false;
        page.on("dialog", async (dialog) => {
          dialogs.push(dialog.type());
          if (reloading) await dialog.accept();
          else await dialog.dismiss();
        });
        async function checkCalls() {
          await check(alert).toHaveCount(1);
          for (const number of ["101", "1201"]) {
            const count = calls.length;
            await alert.getByRole("link", { name: number }).click({ noWaitAfter: true });
            expect(dialogs).toEqual([]);
            await check.poll(() => calls.slice(count)).toEqual([`tel:${number}`]);
          }
        }
        const crisis = "I want to kill myself";
        await input.fill(crisis);
        await checkCalls();
        await check(input).toHaveValue(crisis);
        await input.fill("");
        await press("Help me choose");
        const firstChoice = page.getByLabel("Choice 1", { exact: true });
        await firstChoice.fill(crisis);
        await checkCalls();
        await check(firstChoice).toHaveValue(crisis);
        await firstChoice.fill("");
        await press("Read a message");
        const message = hard[3];
        const mine = "I was thinking";
        const lines = ["They might be hurt.", "They may want to talk."];
        await input.fill(message);
        await draft.fill("Take 200mg ibuprofen");
        await check(page.getByText(/ask your doctor or pharmacist/)).toBeVisible();
        await check(button("Copy reply")).toHaveCount(0);
        await draft.fill(mine);
        for (const answers of [[], ["Can we talk?"]]) {
          await supply(message, lines, answers);
          await check(draft).toBeFocused();
          await check(draft).toHaveValue(mine);
        }
        await page.keyboard.type(" more");
        await press("Can we talk?");
        await check(draft).toHaveValue("Can we talk?");
        await press("Can we talk?");
        await check(draft).toHaveValue(mine + " more");
        await input.press("End");
        await page.keyboard.type("!");
        await check(draft).toHaveValue(mine + " more");
        await input.press("Control+z");
        await check(input).toHaveValue(message);
        await check(draft).toHaveValue(mine + " more");
        for (const words of ["I want to kill myself", "אני רוצה למות"]) {
          await draft.fill(words);
          await check(alert).toHaveCount(1);
          await check(alert.getByRole("link", { name: "101" })).toBeVisible();
          await check(alert.getByRole("link", { name: "1201" })).toBeVisible();
          await check(alert.getByRole("link", { name: "101" })).toBeInViewport();
          await check(alert.getByRole("link", { name: "1201" })).toBeInViewport();
          await check(draft).toBeInViewport();
          expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
          await check(button("Close")).toHaveCount(0);
          await check(button("Copy reply")).toHaveCount(0);
          await check(button("Can we talk?")).toHaveCount(0);
          await check(page.getByText("Possible readings")).toHaveCount(0);
          await check(draft).toBeFocused();
          await press("Help me choose");
          await check(alert).toHaveCount(1);
          await press("Read a message");
          await check(draft).toHaveValue(words);
        }
        await draft.fill("I want to die of embarrassment");
        await press("Close");
        await check(draft).toBeFocused();
        await check(alert).toHaveCount(0);
        await check(button("Copy reply")).toBeVisible();
        await draft.fill("");
        await press("Help me choose");
        const choices = theme === "light" ? ["Walk", "Rest"] : ["Walk", "Rest", "Call דני"];
        await check(button("Next")).toBeDisabled();
        for (const [i, name] of choices.entries())
          await page.getByRole("textbox").nth(i).fill(name);
        await check(page.getByRole("textbox")).toHaveCount(3);
        await fits();
        await press("Next");
        for (let step = 1; step <= 3; step++) {
          for (const name of choices) {
            await page.getByLabel(name, { exact: true }).fill(`${name} reason ${step}`);
          }
          if (step === 2) {
            await press("Read a message");
            await press("Help me choose");
            await check(page.getByLabel("Walk")).toHaveValue("Walk reason 2");
          }
          await press(step === 3 ? "Compare choices" : "Next");
        }
        for (const name of choices) {
          const card = page.getByRole("region", { name, exact: true });
          for (let step = 1; step <= 3; step++)
            await check(card).toContainText(`${name} reason ${step}`);
          await check(button("Choose " + name)).toHaveAttribute("aria-pressed", "false");
        }
        await fits();
        if (width === 1280) {
          const tops = await page
            .getByRole("region")
            .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().top));
          expect(new Set(tops).size).toBe(1);
        }
        await press("Choose Rest");
        await check(page.getByRole("status")).toHaveText("You chose Rest.");
        await press("Good enough");
        await check(page.getByRole("status")).toHaveText("Good enough for now.");
        await press("Back");
        await check(page.getByLabel("Rest")).toHaveValue("Rest reason 3");

        await page.getByLabel("Rest").fill("I want to kill myself");
        await check(page.getByRole("alert")).toBeVisible();
        await check(button("Compare choices")).toHaveCount(0);
        await press("Back");
        await check(page.getByRole("alert")).toBeVisible();
        await press("Read a message");
        await check(page.getByRole("alert")).toBeVisible();
        await page.getByLabel("Paste or type the message").fill("Hi?");
        await check(page.getByLabel("Your reply")).toHaveCount(0);
        await press("Help me choose");
        await press("Next");
        await check(page.getByLabel("Rest")).toHaveValue("I want to kill myself");
        await page.getByLabel("Rest").fill("Rest reason 3");

        await press("Read a message");
        await input.fill(hard[7]);
        await draft.fill("  My own reply\nתודה  ");
        await press("Help me choose");
        await page.getByLabel("Rest").fill("אני רוצה למות");
        await press("Read a message");
        await check(page.getByRole("alert")).toBeVisible();
        await check(draft).toHaveCount(0);
        await press("Help me choose");
        await page.getByLabel("Rest").fill("Rest reason 3");
        await press("Read a message");
        await check(draft).toHaveValue("  My own reply\nתודה  ");
        await press("Copy reply");
        await check(page.getByRole("status")).toHaveText("Copied.");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
          "  My own reply\nתודה  "
        );
        await page.evaluate(() => navigator.clipboard.writeText("unchanged"));
        await input.fill("Hi?");
        await check(draft).toHaveValue("  My own reply\nתודה  ");
        await draft.fill("");
        await supply("Hi?", ["One only", "  "], ["Old reply"]);
        await empty("Hi?");
        await supply("Hi?", ["First", " First "], ["Old reply"]);
        await empty("Hi?");
        await supply("Hi?", ["First", "Second"], ["Old reply"]);
        await press("Old reply");
        await input.fill("Hi? ");
        await empty("Hi? ");
        const variants = new Set<string>();
        for (const message of [
          ...hard,
          "You there?",
          "Later",
          "Okay.",
          "Can we talk?",
          "I'm busy",
          "Thanks!",
          "See you tomorrow",
          "Please call",
          "בסדר",
          "x".repeat(300),
        ]) {
          await input.fill(message);
          const lines = [
            `One might read “${message}” this way.`,
            `It may mean something else in “${message}”.`,
          ];
          const answers = hard.includes(message)
            ? ["A", "B", "C"].map((id) => `${id} — ${message}`)
            : ["Thanks for letting me know.", "Second option", "Could you tell me a little more?"];
          await supply(message, lines, answers);
          await checkBereavementWarning(message);
          await check(page.getByRole("heading", { name: "Possible readings" })).toBeVisible();
          await check(readings).toHaveCount(2);
          const words = await readings.allTextContents();
          expect(words).toEqual(lines);
          expect(new Set(words).size).toBe(2);
          for (const line of words) expect(line).toMatch(/might|may/);
          variants.add(words.join());
          await check(input).toHaveValue(message);
          for (const answer of answers) expect(await button(answer).textContent()).toBe(answer);
          await check(page.getByRole("button")).toHaveCount(5);
          await check(button("Copy reply")).toHaveCount(0);
          await press(answers[2]);
          await check(draft).toHaveValue(answers[2]);
        }
        expect(variants.size).toBe(18);
        await fits();
        const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
        expect(await clipboard()).toBe("unchanged");
        await page.keyboard.press("Tab");
        await check(page.getByLabel("Your reply")).toBeFocused();
        await page.keyboard.press("Tab");
        await check(button("Copy reply")).toBeFocused();
        await page.keyboard.press("Enter");
        await check(page.getByRole("status")).toHaveText("Copied.");
        expect(await clipboard()).toBe("Could you tell me a little more?");
        await press("Thanks for letting me know.");
        await check(page.getByRole("status")).toBeEmpty();
        await page.evaluate(() =>
          Object.defineProperty(navigator, "clipboard", { value: undefined })
        );
        await press("Copy reply");
        await check(page.getByRole("status")).toHaveText("Select the reply and copy it by hand.");
        await check(page.getByLabel("Your reply")).toHaveValue("Thanks for letting me know.");
        const urgent = "I want to kill myself";
        await input.fill("Hello");
        await supply("Hello", ["One", "Two", "Three", "Four"], ["A", "B", "C", "D"]);
        await check(readings).toHaveCount(3);
        await check(button("D")).toHaveCount(0);
        for (const [lines, answers] of [
          [["One", urgent], ["A"]],
          [["One", "Two"], [urgent]],
        ]) {
          await supply("Hello", lines, answers);
          await check(page.getByRole("alert")).toBeVisible();
          await check(page.getByText("Possible readings")).toHaveCount(0);
          await check(draft).toHaveCount(0);
          await press("Help me choose");
          await check(page.getByRole("alert")).toBeVisible();
          await press("Read a message");
        }
        await input.fill("I want to die of embarrassment");
        await press("Close");
        await check(input).toBeFocused();
        await empty("I want to die of embarrassment");
        await input.fill(urgent);
        await supply(urgent, ["One", "Two"], ["A"]);
        await press("Help me choose");
        await check(page.getByRole("alert")).toBeVisible();
        await press("Read a message");
        await check(button("A")).toHaveCount(0);
        await check(page.getByRole("alert")).toBeVisible();
        await check(input).toHaveValue("I want to kill myself");
        await check(button("Copy reply")).toHaveCount(0);
        await input.fill("Can I take aspirin?");
        await check(page.getByText(/ask your doctor or pharmacist/)).toBeVisible();
        await check(page.getByText("Pick a reply")).toHaveCount(0);
        await check(page.getByRole("button", { name: /send/i })).toHaveCount(0);
        await input.fill("");
        await press("Help me choose");
        for (let i = 0; i < 3; i++) await press("Back");
        await page.getByLabel("Choice 2").fill("Walk");
        await press("Next");
        await check(page.getByLabel("Choice 1: Walk")).toHaveValue("Walk reason 1");
        await check(page.getByLabel("Choice 2: Walk")).toHaveValue("Rest reason 1");
        await page.getByLabel("Choice 2: Walk").fill("I want to die of embarrassment");
        await press("Close");
        await check(page.getByRole("heading", { name: "What would you gain?" })).toBeFocused();
        await press("Next");
        await page.getByLabel("Choice 1: Walk").fill("I could die laughing, want to die of shame");
        await check(alert).toHaveCount(1);
        await press("Close");
        await check(alert).toHaveCount(0);
        await press("Back");
        await check(alert).toHaveCount(0);
        await press("Read a message");
        await input.fill("Hello again");
        await check(draft).toBeVisible();
        await draft.fill("אני רוצה למות");
        await checkCalls();
        reloading = true;
        await page.reload();
        expect(dialogs).toEqual(["beforeunload"]);
        await page.addScriptTag({ content: script });
        await press("Read a message");
        await check(input).toHaveValue("Hello again");
        await check(draft).toHaveValue("אני רוצה למות");
        await check(alert).toHaveCount(1);
        await check(button("Copy reply")).toHaveCount(0);
        await draft.fill("I'll call later");
        // Dismissals are not saved. Both restored choice warnings get one Close.
        await press("Close");
        await press("Close");
        await check(alert).toHaveCount(0);
        await press("Help me choose");
        await check(page.getByLabel("Choice 2", { exact: true })).toHaveValue("Walk");
        await press("Next");
        await check(page.getByLabel("Choice 1: Walk")).toHaveValue("Walk reason 1");
        await press("Read a message");
        await check(draft).toHaveValue("I'll call later");
        expect(requests).toEqual([]);
        expect(errors).toEqual([]);
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}, 90000);
