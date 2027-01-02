import { realpathSync } from "node:fs";
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import type { Browser } from "@playwright/test";

import { launchChrome } from "./launch-chrome";

setDefaultTimeout(45000);
let browser: Browser;
let script: string;
beforeAll(async () => {
  const web = process.cwd() + "/apps/web";
  const build = await Bun.build({
    entrypoints: [web + "/app/connect-agent/page.tsx"],
    plugins: [{
      name: "mount",
      setup(builder) {
        builder.onResolve({ filter: /^(react(-dom)?(\/|$)|@\/)/ }, ({ path }) => ({
          path: path.startsWith("@/")
            ? web + path.slice(1) + (path.startsWith("@/lib/") ? ".ts" : ".tsx")
            : realpathSync(web + "/node_modules/" + path + (path.includes("/") ? ".js" : "/index.js")),
        }));
        builder.onLoad({ filter: /connect-agent\/page\.tsx$/ }, async ({path}) => ({
          loader: "tsx",
          contents: `import {createRoot} from "react-dom/client";
            ${await Bun.file(path).text()}
            createRoot(document.body).render(<ConnectAgent/>);`,
        }));
      },
    }],
  });
  script = await build.outputs[0].text();
  browser = await launchChrome({ headless: true });
});
afterAll(() => browser?.close());

async function open() {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  let generation = 0;
  await page.route("**/*", route => route.request().method() === "POST"
    ? route.fulfill({ json: route.request().postDataJSON().op === "list"
      ? { links: [] } : { token: String(++generation) } })
    : route.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.goto("https://tempo.invalid/");
  await page.addScriptTag({ type: "module", content: script });
  await page.waitForSelector("select");
  return page;
}

test("setup is exported only, never rendered", async () => {
  const page = await open();
  await page.selectOption("select", "Claude");
  expect(await page.locator("body").innerText()).not.toContain("mcpServers");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const app of ["Claude", "Cloudroom", "Codex", "OpenMausBot", "Another one"]) {
    await page.selectOption("select", app);
    await page.getByText("Copy the setup", { exact: true }).click();
    const setup = await page.evaluate(() => navigator.clipboard.readText());
    expect(setup).toContain("/api/agent-link/mcp");
    expect(await page.locator("body").innerText()).not.toContain(setup);
    const download = page.waitForEvent("download");
    await page.getByText("Download the setup file").click();
    expect(await Bun.file(await (await download).path()).text()).toBe(setup);
  }
  await page.close();
});

test("a late duplicate clipboard completion cannot consume the next token", async () => {
  const page = await open();
  await page.evaluate(() => {
    let calls = 0;
    navigator.clipboard.writeText = async () => {
      if (++calls === 2) await new Promise<void>(resolve => {
        window.addEventListener("finish", () => resolve(), { once: true });
      });
    };
  });
  await page.fill("input[type=date]", "2099-01-01");
  const create = page.getByText("Create access");
  const copy = page.getByText("Copy private token once");
  await create.click();
  await copy.evaluate(button => { (button as HTMLElement).click(); (button as HTMLElement).click(); });
  await create.click();
  await copy.waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event("finish")));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await copy.isVisible()).toBe(true);
  await page.close();
});

test("connections and activity page independently and keep the task draft", async () => {
  const page = await open();
  const link = { id: "first", program: "Claude", rights: [], expires: "2099-01-01", letters: [] };
  await page.route("**/api/agent-link/owner", route => {
    const { after, before } = route.request().postDataJSON();
    return route.fulfill({ json: after === "first"
      ? { links: [{ ...link, id: "second" }] }
      : before === "entry"
        ? { links: [{ ...link, letters: [{ id: "past", kind: "done", words: "Earlier result" }] }] }
        : { links: [{ ...link, nextLetter: "entry" }], next: "first" } });
  });
  await page.reload();
  await page.addScriptTag({ type: "module", content: script });
  await page.fill("textarea", "  keep spacing  ");
  await page.getByText("Older activity").click();
  await page.getByText("Earlier result").waitFor();
  await page.getByText("Latest activity").click();
  await page.getByText("Next page").click();
  await page.getByText("Claude · second").waitFor();
  await page.getByText("First page").click();
  await page.getByText("Claude · first").waitFor();
  expect(await page.inputValue("textarea")).toBe("  keep spacing  ");
  await page.close();
});

test("a stale reply keeps its words beside the updated question", async () => {
  const page = await open();
  const first = { id: "first", job: "job", kind: "asks", words: "Which day?" };
  const later = { ...first, id: "later", words: "Which time?" };
  const replies: unknown[] = [];
  await page.route("**/api/agent-link/owner", route => {
    const body = route.request().postDataJSON();
    if (body.op === "reply") {
      replies.push(body.question);
      return route.fulfill({ status: 409, json: {} });
    }
    const letters = replies.length ? [later, { ...first, answered: true }] : [first];
    return route.fulfill({ json: { links: [{ id: "link", program: "Claude", rights: [], expires: "2099-01-01", letters }] } });
  });
  await page.reload();
  await page.addScriptTag({ type: "module", content: script });
  const old = page.locator("article").filter({ hasText: "Which day?" });
  await old.locator("textarea").fill("  Monday  ");
  await old.getByText("Reply", { exact: true }).click();
  await page.getByText("Check the latest question before replying.").waitFor();
  expect(replies).toEqual(["first"]);
  await page.getByText("Which time?").waitFor({ timeout: 3000 });
  expect(await old.locator("textarea").inputValue()).toBe("  Monday  ");
  expect(await old.getByRole("button").isDisabled()).toBe(true);
  expect(await old.innerText()).toContain("A newer question replaced this one.");
  expect(await page.locator("article").first().locator("textarea").inputValue()).toBe("");
  await page.close();
});

test("a failed draft read warns before editing", async () => {
  const page = await open();
  await page.route("**/api/agent-link/owner", route => route.fulfill({ json: {
    links: [{ id: "link", program: "Claude", rights: [], expires: "2099-01-01", letters: [] }],
  } }));
  await page.reload();
  await page.evaluate(() => { Storage.prototype.getItem = () => { throw Error(); }; });
  await page.addScriptTag({ type: "module", content: script });
  await page.waitForSelector("textarea");
  expect(await page.getByText("Copy your draft", { exact: false }).isVisible()).toBe(true);
  await page.close();
});

test("polling leaves an in-flight next page selected", async () => {
  const page = await open();
  const link = { id: "first", program: "Claude", rights: [], expires: "2099-01-01", letters: [] };
  const pending = Promise.withResolvers<void>();
  await page.route("**/api/agent-link/owner", async route => {
    const { after } = route.request().postDataJSON();
    if (after) await pending.promise;
    await route.fulfill({ json: after ? { links: [{ ...link, id: "second" }] } : { links: [link], next: "first" } });
  });
  await page.reload();
  await page.evaluate(() => {
    const interval = window.setInterval;
    window.setInterval = (callback, ms, ...args) => {
      if (ms === 15000) window.addEventListener("poll", () => callback());
      return interval(callback, ms, ...args);
    };
  });
  await page.addScriptTag({ type: "module", content: script });
  await page.getByText("Next page").click();
  await page.evaluate(() => window.dispatchEvent(new Event("poll")));
  pending.resolve();
  await page.getByText("Claude · second").waitFor({ timeout: 3000 });
  await page.close();
});
