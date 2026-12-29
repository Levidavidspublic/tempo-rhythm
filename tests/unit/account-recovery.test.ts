import { build, file, spawnSync } from "bun";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { join } from "node:path";
import type { Hub, Manage } from "../../apps/web/components/settings/AccountRecovery";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const flow = join(web, "components/flow");
let browser: Browser;
let script: string;
let css: string;
const address = "https://mint.example.org/mcp";

beforeAll(async () => {
  const bundle = spawnSync([
    process.execPath,
    "build",
    join(web, "components/settings/account-recovery.fixture.tsx"),
    "--target",
    "browser",
    "--define",
    'process.env.NODE_ENV="production"',
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  const styles = await build({ entrypoints: [join(flow, "flow.css")], external: ["*.woff2"] });
  css = [
    (await file(join(web, "app/globals.css")).text()).match(/:root\s*\{[^}]+\}/)?.[0],
    await styles.outputs[0].text(),
    await file(join(flow, "areas/connected-accounts.css")).text(),
  ].join("\n");
  browser = await launchChrome({});
}, 30000);

afterAll(async () => {
  await browser?.close();
});

function personalStore(address: string) {
  const socket = process.env.TEMPO_ACCOUNTS_TEST_SOCKET;
  const user = crypto.randomUUID();
  let id = crypto.randomUUID();
  let saved = [address];
  function query(sql: string) {
    if (!socket || !/^\/tmp\/tempo-accounts\.[a-zA-Z0-9]{8}$/.test(socket)) throw Error();
    const result = spawnSync(
      ["psql", "-X", "-qAt", "-h", socket, "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
      {
        stdin: Buffer.from(sql),
      }
    );
    if (!result.success) throw Error("Local Postgres failed");
    return result.stdout.toString().trim();
  }
  function rpc(op: string, fields = {}) {
    const json = JSON.stringify({ id, ...fields }).replaceAll("'", "''");
    return JSON.parse(query(`select connected_accounts('${user}','${op}','${json}'::jsonb);`));
  }
  function reconnect() {
    id = crypto.randomUUID();
    if (socket) {
      const grant = { hash: crypto.randomUUID(), pending: "stub", subject: user, sealed: "stub" };
      for (const op of ["start", "consume", "commit"]) rpc(op, grant);
    }
  }
  if (socket) {
    query(
      `insert into auth.users(id) values ('${user}'); insert into account_gate(user_id) values ('${user}');`
    );
    reconnect();
    rpc("import", { url: address, entry: { app: "app_mint", publicServer: false } });
    rpc("reauth", { before: "stub" });
  }
  return {
    reconnect,
    read: (): string[] => (socket ? Object.keys(rpc("read").imports) : saved),
    forget() {
      if (socket) rpc("forget", { url: address });
      saved = [];
    },
  };
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const focused = (page: Page, name: string) =>
  button(page, name).evaluate((el) => el === document.activeElement);

for (const width of [390, 768, 1440]) {
  test(`local hub recovery, cancellation and scoped removal at ${width}`, async () => {
    const otherAddress = "https://fern.example.org/mcp";
    const store = personalStore(address);
    const alternate = personalStore(otherAddress);
    const stores = { Executor: store, ContextForge: alternate };
    const addresses = { Executor: address, ContextForge: otherAddress };
    let hub: Hub = "Executor";
    let revision = crypto.randomUUID();
    const expired = { Executor: true, ContextForge: true };
    let fail = true;
    const changes: string[] = [];
    const manage: Manage = async (request) => {
      if (fail) {
        fail = false;
        throw Error("Offline");
      }
      if (request) {
        if (request.revision !== revision) throw Error("Stale");
        const { change } = request;
        if (change.op === "switch") hub = change.hub;
        else if (change.op === "forget") {
          if (expired[hub] || change.address !== addresses[hub]) throw Error();
          stores[hub].forget();
        } else {
          if (expired[hub] && change.op === "rotate") throw Error();
          stores[hub].reconnect();
          expired[hub] = false;
        }
        changes.push(change.op);
        revision = crypto.randomUUID();
      }
      return {
        hub,
        revision,
        expired: expired[hub],
        imports: expired[hub] ? [] : stores[hub].read(),
      };
    };
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(4000);
    try {
      await page.setContent(
        '<div class="tf" data-tempo-flow><aside class="rail"></aside><main><header></header><div class="content" id="flow-content"></div></main></div>'
      );
      await page.addStyleTag({ content: css });
      const gate = Promise.withResolvers<void>();
      await page.exposeFunction("localAccountHub", async (request: Parameters<Manage>[0]) => {
        await gate.promise;
        return manage(request);
      });
      await page.exposeFunction("listAccounts", () => ({
        services: stores[hub].read().map((key) => ({
          key,
          name: hub === "Executor" ? "Mint" : "Fern",
          permissions: "Ask before each call",
          accounts: (hub === "Executor" ? ["Garden", "Books"] : ["Woods"]).map((name) => ({
            name,
            id: name,
            lastUsed: null,
          })),
        })),
      }));
      await page.evaluate(() => {
        const fixture = window as Window & { listAccounts?: () => Promise<unknown> };
        window.fetch = async (url, init) => {
          if (url !== "/api/connect/executor" || JSON.parse(String(init?.body)).op !== "list")
            throw Error();
          return Response.json(await fixture.listAccounts!());
        };
      });
      await page.addScriptTag({ content: script });
      await page.getByText("Loading account hub…").waitFor();
      gate.resolve();
      await button(page, "Reload hub").press("Enter");
      await page.getByText(/Access expired/).waitFor();
      expect(await page.getByRole("article").count()).toBe(0);
      async function confirm(name: string) {
        await button(page, name).press("Enter");
        const removing = name.startsWith("Remove server ");
        const dialog = page.getByRole("dialog", { name: removing ? "Remove server?" : `${name}?` });
        await dialog.waitFor();
        if (removing)
          expect(await dialog.locator("bdi").textContent()).toBe(
            name.slice("Remove server ".length)
          );
        expect(await focused(page, "Cancel")).toBe(true);
        await page.keyboard.press("Tab");
        expect(await focused(page, "Confirm")).toBe(true);
        await page.keyboard.press("Space");
        await page.getByRole("dialog").waitFor({ state: "hidden" });
      }
      await confirm("Reconnect Executor");
      await page.getByText("Books").waitFor();
      expect(await page.getByRole("article").count()).toBe(2);
      const remove = `Remove server ${address}`;
      await button(page, remove).press("Enter");
      await page.getByRole("dialog").waitFor();
      const panel = page.getByRole("region", { name: "Executor", exact: true });
      expect(
        await panel
          .locator("button, p, bdi, h3")
          .evaluateAll((nodes) =>
            nodes.every((n) => parseFloat(getComputedStyle(n).fontSize) >= 18)
          )
      ).toBe(true);
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      expect(await focused(page, "Cancel")).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
      expect(
        await page
          .locator("section")
          .first()
          .evaluate((el) => el.getAnimations({ subtree: true }).length)
      ).toBe(0);
      if (process.env.TEMPO_ACCOUNT_PICTURES === "1")
        await page.screenshot({ path: `/tmp/bc6review${width}.png` });
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      expect(await focused(page, remove)).toBe(true);
      expect(changes).toEqual(["reconnect"]);
      await confirm("Renew access");
      await page.getByText("Access renewed.").waitFor();
      expect(await focused(page, "Renew access")).toBe(true);
      await confirm("Use ContextForge");
      await confirm("Reconnect ContextForge");
      await page.getByText("Woods").waitFor();
      expect(await page.getByText("Books").count()).toBe(0);
      await confirm(`Remove server ${otherAddress}`);
      await page.getByText("Server removed from Tempo.").waitFor();
      expect(alternate.read()).toEqual([]);
      expect(store.read()).toEqual([address]);
      await page.getByText("No personal servers saved here.").waitFor();
      expect(await page.getByRole("article").count()).toBe(0);
      await confirm("Use Executor");
      await page.getByText("Books").waitFor();
      if (process.env.TEMPO_ACCOUNT_PICTURES === "1")
        await page.screenshot({ path: `/tmp/bc6list${width}.png`, fullPage: true });
      revision = crypto.randomUUID();
      await confirm(remove);
      await page.getByText(/Couldn’t confirm the change/).waitFor();
      expect(store.read()).toEqual([address]);
      await button(page, "Reload hub").press("Enter");
      await confirm(remove);
      await page.getByText("Server removed from Tempo.").waitFor();
      expect(await page.locator("h2:focus").textContent()).toBe("Executor");
      expect(store.read()).toEqual([]);
      await confirm("Reconnect Executor");
      await page.getByText("No personal servers saved here.").waitFor();
      expect(changes).toEqual([
        "reconnect",
        "rotate",
        "switch",
        "reconnect",
        "forget",
        "switch",
        "forget",
        "reconnect",
      ]);
      expect(store.read()).toEqual([]);
    } finally {
      await page.close();
    }
  }, 20000);
}
