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

          const { client, account, signOut } = practice();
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
    const dialogs: string[] = [];
    page.on("dialog", async (dialog) => {
      dialogs.push(dialog.type());
      await dialog.dismiss();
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
        return route.fulfill({ json: { entries: saved } });
      if (entry.op !== "private.save" || offline) return route.abort();
      if (delayed) await resumeSave.promise;
      const row = { ...entry, rev: 1 };
      saved.push(row);
      return route.fulfill({ json: { entry: row } });
    });
    await page.goto("https://fixture.test/tracking");
    await page.addScriptTag({ content: script, type: "module" });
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
    await page.close();
  }
} finally {
  await browser.close();
}
