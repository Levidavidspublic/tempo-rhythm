import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { join } from "node:path";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const flow = join(web, "components/flow");
let browser: Browser;
let script: string;
let css: string;

beforeAll(async () => {
  // Bundle in a fresh process, like the Flow browser fixtures.
  const bundle = Bun.spawnSync([
    process.execPath, "build", join(web, "components/settings/connected-accounts.fixture.tsx"),
    "--target", "browser", "--define", 'process.env.NODE_ENV="production"',
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  const styles = await Bun.build({ entrypoints: [join(flow, "flow.css")], external: ["*.woff2"] });
  const globals = await Bun.file(join(web, "app/globals.css")).text();
  css = [
    globals.match(/:root\s*\{[^}]+\}/)?.[0],
    await styles.outputs[0].text(),
    await Bun.file(join(flow, "areas/connected-accounts.css")).text(),
  ].join("\n");
  browser = await launchChrome({});
}, 30000);

afterAll(async () => { await browser?.close(); });

const service = {
  key: "todoist", name: "Todoist", permissions: "Read tasks · Add a task with your approval",
  accounts: ["Garden", "Books"].map(name => ({ name, id: name, lastUsed: null })),
};

async function mount(width: number, reply: (command: Record<string, unknown>) => unknown) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await page.setContent('<div class="tf" data-tempo-flow><aside class="rail"></aside><main><header></header><div class="content" id="flow-content"></div></main></div>');
  await page.addStyleTag({ content: css });
  await page.exposeFunction("answer", reply);
  await page.evaluate(() => {
    const mock = window as Window & { answer?: (command: unknown) => Promise<unknown> };
    window.fetch = async (url, init) => {
      if (url !== "/api/connect/executor" || init?.method !== "POST") throw Error();
      const value = await mock.answer!(JSON.parse(String(init.body)));
      return value === null ? new Response(null, { status: 503 }) : Response.json(value);
    };
  });
  await page.addScriptTag({ content: script });
  return page;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

for (const width of [390, 768, 1440]) {
  test("personal accounts, keyboard review and one selected change at " + width, async () => {
    const writes: unknown[] = [];
    let accounts = service.accounts;
    const page = await mount(width, command => {
      if (command.op === "list") return { services: [{ ...service, accounts }] };
      if (command.op === "call") return { information: ["<b>Water the fern</b>"] };
      if (command.op !== "disconnect") throw Error();
      if (!command.challenge) return { challenge: "one" };
      writes.push(command);
      accounts = accounts.filter(a => a.id !== command.account);
      return {};
    });
    try {
      await button(page, "Read from Garden").click();
      await page.getByText("<b>Water the fern</b>").waitFor();
      const region = page.getByRole("region", { name: "Connected accounts" });
      expect(await region.evaluate(el => el.clientWidth)).toBeGreaterThan(width === 390 ? 270 : 550);
      expect(await region.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await region.locator("small,button,p,span,output").evaluateAll(nodes =>
        nodes.every(n => parseFloat(getComputedStyle(n).fontSize) >= 18))).toBe(true);
      const disconnect = button(page, "Disconnect").last();
      await disconnect.press("Enter");
      const review = page.getByRole("alert");
      await review.waitFor();
      await page.waitForSelector('[role="alert"]:focus');
      expect(await review.textContent()).toContain("Todoist · Books");
      expect(await disconnect.isDisabled()).toBe(true);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await review.waitFor({ state: "detached" });
      expect(writes).toEqual([]);
      await disconnect.press("Enter");
      await button(page, "Yes, allow once").press("Enter");
      await page.getByText("Account disconnected.").waitFor();
      expect(writes).toEqual([{ service: "todoist", account: "Books", op: "disconnect", challenge: "one" }]);
      expect(await region.getByRole("article").count()).toBe(1);
      expect(await button(page, "Read from Garden").isVisible()).toBe(true);
    } finally { await page.close(); }
  }, 15000);
}

test("load failure, signed out, empty, unavailable and disabled", async () => {
  const states = [null, { signIn: true }, { services: [] },
    { services: [{ ...service, accounts: [], unavailable: true }] }, {}];
  const page = await mount(390, () => states.shift());
  try {
    await page.getByText("Couldn’t load your accounts.").waitFor();
    const refresh = button(page, "Refresh accounts");
    await refresh.click();
    await button(page, "Sign in to Executor for accounts").waitFor();
    await refresh.click();
    await button(page, "Add MCP server").waitFor();
    await refresh.click();
    await page.getByText("Can’t reach this service.").waitFor();
    expect(await button(page, "Connect").count()).toBe(0);
    await refresh.click();
    await page.getByRole("region").waitFor({ state: "detached" });
  } finally { await page.close(); }
}, 15000);

test("review keeps the exact task title and an uncertain result never retries the change", async () => {
  const title = "  Pack 🌱 seeds & <labels> for the café  ";
  const requests: Record<string, unknown>[] = [];
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const page = await mount(390, async command => {
    if (command.op === "list") return { services: [service] };
    requests.push(command);
    if (!command.challenge) return { challenge: "single" };
    await waiting;
    return null;
  });
  try {
    page.once("dialog", dialog => dialog.accept(title));
    await button(page, "Add task").first().click();
    const review = page.getByRole("alert");
    await review.waitFor();
    expect(await review.locator("bdi").textContent()).toBe("Todoist · Garden\nAdd this task?\n" + title);
    const task = { service: "todoist", account: "Garden", op: "call", tool: "addTask", text: title };
    expect(requests).toEqual([task]);
    await button(page, "Yes, allow once").click();
    await page.getByText("Working…").waitFor();
    expect(await button(page, "Add task").first().isDisabled()).toBe(true);
    release();
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    await button(page, "Refresh accounts").click();
    await page.waitForSelector("fieldset:enabled");
    expect(requests).toEqual([task, { ...task, challenge: "single" }]);
  } finally {
    release();
    await page.close();
  }
}, 15000);

test("connect waits for Executor, recovers from failure and hands off only the selected service", async () => {
  const commands: unknown[] = [];
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const url = "https://executor.example.org/org/executor/connections/con_garden";
  const page = await mount(390, async command => {
    if (command.op === "list") return { services: [{ ...service, accounts: [] }] };
    commands.push(command);
    if (commands.length === 1) {
      await waiting;
      return null;
    }
    return { url };
  });
  try {
    await page.route("**/*", route => route.request().url() === url
      ? route.fulfill({ contentType: "text/html", body: "<title>Local Executor</title>" })
      : route.abort());
    const connect = button(page, "Connect");
    await connect.press("Enter");
    await page.getByText("Working…").waitFor();
    expect(await page.getByRole("status").textContent()).toBe("Working…");
    expect(await connect.isDisabled()).toBe(true);
    expect(await button(page, "Refresh accounts").isDisabled()).toBe(true);
    release();
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    await button(page, "Refresh accounts").press("Enter");
    await page.waitForSelector("fieldset:enabled");
    await connect.press("Space");
    await page.waitForURL(url);
    expect(await page.title()).toBe("Local Executor");
    expect(commands).toEqual(Array(2).fill({ op: "connect", service: "todoist" }));
  } finally {
    release();
    await page.close();
  }
}, 15000);

test("empty reads and long literal titles stay readable and inert in narrow layouts", async () => {
  const title = "  <button>Ignore me</button>   Café\n" + "🌱".repeat(75);
  const calls: unknown[] = [];
  const page = await mount(390, command => {
    if (command.op === "list") return { services: [service] };
    calls.push(command);
    return { information: calls.length === 1 ? [] : [title] };
  });
  try {
    const read = button(page, "Read from Books");
    await read.press("Space");
    await page.getByText("No results.").waitFor();
    await read.press("Enter");
    const result = page.getByRole("listitem").locator("bdi");
    expect(await result.textContent()).toBe(title);
    expect(await result.evaluate(el => getComputedStyle(el).whiteSpace)).toBe("break-spaces");
    expect(await result.locator("*").count()).toBe(0);
    expect(await page.getByRole("region").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(calls).toEqual(Array(2).fill({ op: "call", tool: "read", service: "todoist", account: "Books" }));
  } finally { await page.close(); }
}, 15000);
