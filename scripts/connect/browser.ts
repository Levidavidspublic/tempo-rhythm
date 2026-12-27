import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { provider } from "./fake";
import { executor } from "../../apps/web/lib/server/ops/executor";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

export async function browserProof(
  origin: string,
  task: string,
  u: string,
  db: Rpc,
  isConnected: () => Promise<boolean>
) {
  const bundle = await Bun.build({
    entrypoints: [import.meta.dir + "/fixture.tsx"],
    target: "browser",
    format: "iife",
    // A bundled fetch dependency reads global.Promise before the fixture registers.
    define: { global: "globalThis", "process.env": '{"NODE_ENV":"production"}' },
    loader: { ".css": "text" },
  });
  if (!bundle.success) throw Error(bundle.logs.map((l) => l.message).join(", "));
  const executablePath = existsSync(chromium.executablePath())
    ? chromium.executablePath()
    : "/usr/bin/chromium";
  const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.name));
    await page.route("**/*", async (route) => {
      const target = new URL(route.request().url());
      if (target.origin === origin && target.pathname === "/")
        return route.fulfill({ contentType: "text/html", body: "<body></body>" });
      if (target.origin === origin && target.pathname.startsWith("/api/connect/"))
        return route.continue();
      if (
        target.origin === "https://executor.example.invalid" &&
        target.pathname === "/authorize"
      ) {
        const consent = await provider.send(target.href);
        await executor(u, db, provider).callback(
          new URL(consent.headers.get("location")!).searchParams
        );
        return route.fulfill({ status: 302, headers: { location: origin + "/" } });
      }
      return route.abort();
    });
    const mount = async () => {
      // The app shell imports Tailwind's reset before Flow's styles.
      await page.addStyleTag({
        content: await Bun.file("apps/web/node_modules/tailwindcss/preflight.css").text(),
      });
      await page.addStyleTag({
        content: await Bun.file("packages/ui/src/theme/tempo-flow-tokens.css").text(),
      });
      await page.addStyleTag({
        content: await Bun.file("apps/web/components/flow/flow.css").text(),
      });
      await page.addScriptTag({ content: await bundle.outputs[0].text() });
      if (!(await page.evaluate(() => typeof window.openFixture === "function")))
        throw Error("Flow fixture failed to register. " + errors.join(", "));
    };
    const open = async (path: string) => {
      const connected = await isConnected();
      await page.evaluate(([p, t, c]) => window.openFixture(p, t, c), [path, task, connected]);
      await page.locator("fieldset").first().waitFor();
    };
    const click = (name: string) => page.getByRole("button", { name, exact: true }).first().click();
    const capture = async (label: string, focus?: string) => {
      const fits = await page.evaluate(() => {
        const dialog = document.querySelector("[role=dialog]");
        return document.documentElement.scrollWidth <= window.innerWidth &&
          (!dialog || dialog.scrollWidth <= dialog.clientWidth);
      });
      if (!fits) throw Error("Horizontal overflow on " + label);
      if (!process.argv.includes("--evidence")) return;
      if (focus)
        await page.getByText(focus, { exact: true }).first().evaluate((el) =>
          el.scrollIntoView({ block: "center", behavior: "instant" })
        );
      await page.screenshot({ path: "test-results/connect-" + label + ".png" });
    };
    await page.goto(origin + "/");
    await mount();
    await open("/settings/integrations");
    await capture("connections");
    await page.getByLabel("Token name").fill("Browser proof");
    await click("Create token");
    await click("Hide token");
    await page.getByLabel("Copy now. This token is shown once.").waitFor({ state: "detached" });
    await capture("tokens", "Browser proof");
    await click("Revoke");
    await page.getByText("Browser proof", { exact: true }).waitFor({ state: "detached" });
    await Promise.all([page.waitForEvent("load"), click("Connect Executor")]);
    await mount();
    await open("/settings/integrations");
    await page.getByText("Connected.", { exact: true }).waitFor();
    await page.locator("input[type=file]:enabled").waitFor();
    await page
      .getByLabel("Import skills")
      .setInputFiles({
        name: "SKILL.md",
        mimeType: "text/markdown",
        buffer: Buffer.from(
          "---\nname: sketch\ndescription: Help with sketching\n---\n- Outline {{task}}"
        ),
      });
    await page.getByText("sketch", { exact: true }).waitFor();
    await page.getByLabel("Search skills").fill("sketch");
    await page.getByText("baking", { exact: true }).waitFor({ state: "detached" });
    await capture("skills", "Search skills");
    await click("On");
    await click("Off");
    await page.getByRole("button", { name: "On", exact: true }).waitFor();
    await open("/settings");
    await click("Skills");
    await page.getByText("sketch", { exact: true }).waitFor();
    await open("/coach");
    await page.getByLabel("Draft an action").fill("sketch an owl");
    await click("Find a skill for this task");
    await page.getByText("Coach used sketch").waitFor();
    await page.getByText("Outline sketch an owl", { exact: true }).waitFor();
    await capture("draft", "Coach used sketch");
    await page.getByLabel("Look up a memory through Executor").fill("sample");
    await click("Look up");
    await page.getByText("Nowledge Mem · Test note").waitFor();
    await page.getByText("Coach can’t save to Nowledge yet.", { exact: false }).waitFor();
    await capture("coach", "Nowledge Mem");
    await open("/tasks");
    await click("One");
    await click("Ask");
    const jobs = page.getByRole("dialog").locator("article");
    await jobs.filter({ hasText: "Read One" }).getByText("Done", { exact: true }).waitFor();
    await click("Review send");
    await page.getByRole("button", { name: "Not now", exact: true }).waitFor();
    await jobs.filter({ hasText: "Demo · send via Executor" }).waitFor();
    if (await page.getByRole("dialog").getByText(/tools\.demo\./).count())
      throw Error("Tool path visible in task");
    await capture("approval");
    await click("Not now");
    await page.getByText("Declined", { exact: true }).first().waitFor();
    await click("Review send");
    await click("Yes");
    await page.getByText("Send to the test inbox?").first().waitFor();
    await click("Yes");
    await page.getByText("Approved test result").first().waitFor();
    await click("Close");
    await click("One");
    await jobs.filter({ hasText: "Approved test result" }).getByText("Done").waitFor();
    await capture("result");
    await open("/settings/integrations");
    await click("Disconnect");
    await click("Yes, disconnect");
    await page.getByText("Disconnected.", { exact: true }).waitFor();
    await capture("disconnect", "Disconnected.");
    if (errors.length) throw Error(errors.join(", "));
    console.log(
      "PASS Chromium signed-in Flow, token controls, OAuth redirect, skills, Coach, task approvals and disconnect"
    );
  } finally {
    await browser.close();
  }
}
