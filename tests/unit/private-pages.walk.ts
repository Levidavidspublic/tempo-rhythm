// Run from the repo root with bun tests/unit/private-pages.walk.ts.
// Real workspace and navigation, isolated identity and controllable save failures.
import { chromium } from "@playwright/test";
import { resolve } from "node:path";

const web = resolve("apps/web");
const bundle = await Bun.build({
  entrypoints: [import.meta.path],
  target: "browser",
  define: { "process.env": '{"NODE_ENV":"production"}' },
  loader: { ".css": "text" },
  plugins: [
    {
      name: "private-workspace",
      setup(build) {
        build.onLoad({ filter: /private-pages\.walk\.ts$/ }, () => ({
          loader: "tsx",
          contents: `
          import { createElement as h } from "${web}/node_modules/react";
          import { createRoot } from "${web}/node_modules/react-dom/client";
          import { LocaleProvider } from "${web}/components/providers/LocaleProvider";
          import { ThemeProvider } from "${web}/components/providers/ThemeProvider";
          import { practice } from "${web}/lib/insforge/flow/practice";
          import { Workspace } from "${web}/components/flow/App";

          const make = crypto.randomUUID.bind(crypto);
          crypto.randomUUID = () => window.fixtureOwner;
          const { client, account, signOut } = practice();
          crypto.randomUUID = make;
          account.profile = await client.updateProfile(account.user.id, { onboardedAt: 1 });
          const root = createRoot(document.body);
          const render = () => root.render(
            h(LocaleProvider, null, h(ThemeProvider, null, h(Workspace, {
              session: { status: "approved", client, account }, mock: false,
              path: location.pathname, exit: () => window.exited = true, invalidate: signOut
            })))
          );
          const push = history.pushState.bind(history);
          history.pushState = (...args) => { push(...args); render(); };
          addEventListener("popstate", render);
          render();
        `,
        }));
      },
    },
  ],
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const script = await bundle.outputs[0].text();
const browser = await chromium.launch({ args: ["--no-sandbox"] });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      reducedMotion: "reduce",
    });
    const check = (ok: boolean, step: string) => {
      console.log(width, ok ? "PASS" : "FAIL", step);
      if (!ok) process.exitCode = 1;
    };
    let offline = true;
    const saved: Record<string, unknown>[] = [];
    const resumeSave = Promise.withResolvers<void>();
    let delayed = false;
    const committed = Promise.withResolvers<void>();
    const reply = Promise.withResolvers<void>();
    let holdReply = false;
    const dialogs: string[] = [];
    let accept = false;
    page.on("dialog", async (dialog) => {
      dialogs.push(dialog.type());
      if (accept) await dialog.accept();
      else await dialog.dismiss();
    });
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (request.isNavigationRequest())
        return route.fulfill({
          contentType: "text/html",
          body: "<body></body>",
        });
      if (!request.url().endsWith("/api/flow/pages")) return route.abort();
      const entry = request.postDataJSON();
      if (entry.op === "private.open")
        return route.fulfill({ json: { entries: saved.filter((row) => row.account === entry.account) } });
      if (entry.op !== "private.save" || offline) return route.abort();
      if (delayed) await resumeSave.promise;
      const index = saved.findIndex((e) => e.account === entry.account && e.id === entry.id);
      if ((saved[index]?.rev ?? 0) !== entry.rev)
        return route.fulfill({ status: 409, json: { error: "conflict" } });
      const row = { ...entry, rev: entry.rev + 1 };
      if (index < 0) saved.push(row);
      else saved[index] = row;
      if (holdReply) {
        committed.resolve();
        await reply.promise;
      }
      return route.fulfill({ json: { entry: row } });
    });
    await page.goto("https://fixture.test/tracking");
    const mount = (owner = "11111111-1111-4111-8111-111111111111") =>
      page.addScriptTag({ content: `window.fixtureOwner = "${owner}";` + script, type: "module" });
    await mount();
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const open = () => button("Private pages and log").click();
    const words = page.getByLabel("My words");
    const draft = "Reed\nSecond line";
    const warning = page.getByText("Something is not saved yet.", {
      exact: true,
    });
    await open();
    await button("New private log entry").click();
    await words.fill("I want to kill myself");
    const help = page.getByRole("dialog").getByRole("alert");
    for (const number of ["101", "1201"])
      check(await help.locator(`a[href="tel:${number}"]`).isVisible(), "tap " + number + " while typing");
    await words.fill(draft);
    const date = page.getByLabel("Date", { exact: true });
    const today = await date.inputValue();
    for (const value of ["", today]) {
      const reason = value ? "offline" : "empty date";
      await date.fill(value);
      const failed =
        value &&
        page.waitForEvent("requestfailed", (r) =>
          r.url().endsWith("/api/flow/pages"),
        );
      await button("Cover").click();
      if (failed) await failed;
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      check(await page.locator("output").filter({ hasText: "Something is not saved yet." }).isVisible(),
        reason + " uses native status output");
      check(await warning.isVisible(), reason + " warning");
      check(
        !(await page.locator("body").innerText()).includes("Reed"),
        "private words hidden",
      );
      await button("Sign out").click();
      check(
        dialogs.pop() === "confirm" &&
          !(await page.evaluate(() => Reflect.get(window, "exited"))),
        reason + " blocks sign-out",
      );
      await open();
      check(
        (await words.inputValue()) === draft,
        reason + " preserves both lines",
      );
    }
    await button("Cover").click();
    const todayScreen = () =>
      button("Today")
        .or(page.getByRole("link", { name: "Today", exact: true }))
        .first()
        .click();
    await todayScreen();
    await button("Private pages and log").waitFor({ state: "detached" });
    const canLeave = () =>
      page.evaluate(() =>
        window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
      );
    check(!(await canLeave()), "reload guarded on Today");
    await page.goBack();
    await open();
    check(
      (await words.inputValue()) === draft,
      "round trip preserves both lines",
    );
    offline = false;
    await button("Save privately").click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    await button("Cover").click();
    check(
      (await canLeave()) && !(await warning.isVisible()),
      "successful retry clears warning and reload guard",
    );
    await open();
    await button("New private page").click();
    await words.fill("Willow");
    delayed = true;
    await button("Cover").click();
    await open();
    resumeSave.resolve();
    await page.getByText("Saved.", { exact: true }).waitFor();
    check(
      (await page.getByRole("button", { name: /Reed/ }).isVisible()) &&
        (await page.getByRole("button", { name: /Willow/ }).isVisible()),
      "quick reopen shows both entries after a slow save",
    );

    offline = true;
    await button("New private page").click();
    await words.fill(draft);
    const failure = page.waitForEvent("requestfailed", (r) =>
      r.url().endsWith("/api/flow/pages"),
    );
    await page.keyboard.press("Escape");
    await failure;
    await todayScreen();
    await button("Private pages and log").waitFor({ state: "detached" });
    await page.reload().catch((error) => {
      if (!dialogs.includes("beforeunload")) throw error;
    });
    const warned = dialogs.pop() === "beforeunload";
    check(warned, "browser asks before reloading Today");
    if (warned) {
      await page.goBack();
      await open();
    }
    check(
      warned && (await words.inputValue()) === draft,
      "canceling reload preserves private page text",
    );
    const reload = async (owner?: string) => {
      accept = true;
      await page.reload();
      accept = false;
      await mount(owner);
    };
    for (const step of ["open", "covered", "Today", "empty date"]) {
      if (step === "empty date") {
        offline = false;
        await date.fill("");
      }
      if (step !== "open") await button("Cover").click();
      if (step === "Today") await todayScreen();
      await reload();
      if (step === "Today") {
        await button("Sign out").waitFor();
        check(!(await canLeave()), "Today guards recovered draft");
        accept = true;
        await page.goto("https://fixture.test/tracking");
        accept = false;
        await mount();
      }
      await open();
      await page.getByRole("dialog").locator("fieldset:enabled").waitFor();
      const restored = await words.count() === 1 && await words.inputValue() === draft;
      check(restored, step + " accepted reload restores both lines");
    }
    check(await date.inputValue() === "", "empty date stays editable");
    await date.fill(today);
    offline = false;
    await button("Save privately").click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    const stored = () => page.evaluate(() => JSON.stringify(sessionStorage));
    check(!(await stored()).includes("Reed"), "retry removes tab copy");
    offline = true;
    await button("New private log entry").click();
    await words.fill("Juniper");
    await page.getByLabel("My tags").fill("leaf");
    await page.getByLabel("Score (optional)").selectOption("0");
    await reload();
    await open();
    await page.getByRole("dialog").locator("fieldset:enabled").waitFor();
    check(await words.count() === 1 && await words.inputValue() === "Juniper" &&
      await page.getByLabel("My tags").inputValue() === "leaf" &&
      await page.getByLabel("Score (optional)").inputValue() === "0", "log words, tags and zero survive");
    check(!(await page.evaluate(() => JSON.stringify(localStorage))).includes("Juniper"),
      "draft stays out of persistent storage");
    await page.evaluate(() => {
      const key = "tempo:tasks:private-draft:v1";
      const value = JSON.parse(sessionStorage.getItem(key) ?? "{}");
      sessionStorage.setItem(key, JSON.stringify({ ...value, savedAt: Date.now() - 7200000 }));
    });
    await reload();
    await open();
    await button("New private page").waitFor();
    check(!(await stored()).includes("Juniper") && await words.count() === 0, "expired tab draft cleared");
    await button("New private page").click();
    await words.fill("Juniper");
    await reload("22222222-2222-4222-8222-222222222222");
    await open();
    await button("New private page").waitFor();
    check(!(await stored()).includes("Juniper") && await words.count() === 0, "another account clears the draft");
    await button("New private page").click();
    await words.fill("Birch");
    await button("Cover").click();
    accept = true;
    await button("Sign out").click();
    check(dialogs.pop() === "confirm" && !(await stored()).includes("Birch"), "confirmed sign-out clears the draft");

    await reload();
    offline = false;
    await open();
    await button("New private page").click();
    await words.fill("Elm");
    holdReply = true;
    await button("Cover").click();
    await committed.promise;
    const key = "tempo:tasks:private-draft:v1";
    const original = await page.evaluate((k) => sessionStorage.getItem(k), key);
    await reload();
    holdReply = false;
    reply.resolve();
    await open();
    await page.getByRole("dialog").locator("fieldset:enabled").waitFor();
    check(await words.inputValue() === "Elm" && !(await stored()).includes("Elm") &&
      await canLeave(), "lost reply reconciles the saved page on reopen");
    await words.fill("Elm and ash");
    await button("Save privately").click();
    await page.getByText(/^(Saved\.|Couldn’t finish\.)/).waitFor();
    check(await button("New private page").isVisible() &&
      saved.filter((e) => e.body === "Elm and ash" && e.rev === 2).length === 1 &&
      !saved.some((e) => e.body === "Elm"), "new words save to the original entry after reload");

    // A second tab still has the original draft, but the saved page has changed.
    if (!original) throw Error("Missing draft before reload");
    await page.evaluate(([k, value]) => sessionStorage.setItem(k, value), [key, original]);
    await reload();
    await open();
    await page.getByRole("dialog").locator("fieldset:enabled").waitFor();
    check(await words.inputValue() === "Elm" && !(await canLeave()), "different draft stays guarded");
    await button("Save privately").click();
    await button("Keep edits as a new entry").click();
    await button("Save privately").click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    check(saved.some((e) => e.body === "Elm and ash") && saved.some((e) => e.body === "Elm"),
      "a revision-zero conflict can keep both versions");
    await page.close();
  }
} finally {
  await browser.close();
}
