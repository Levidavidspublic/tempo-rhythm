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
  let linked = ["Garden", "Books"];
  let approval: string | undefined;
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
    approval = undefined;
    if (socket) {
      const grant = { hash: crypto.randomUUID(), pending: "stub", subject: user, sealed: "stub" };
      for (const op of ["start", "consume", "commit"]) rpc(op, grant);
    }
  }
  if (socket) {
    query(
      `insert into auth.users(id) values ('${user}'); insert into account_gate(user_id) values ('${user}');`
    );
    // This table belongs only to the disposable provider stub. Tempo stores the grant separately.
    query(`create table if not exists stub_executor_links (
      owner_id uuid, account_name text, primary key(owner_id, account_name));
      insert into stub_executor_links values ('${user}', 'Garden'), ('${user}', 'Books');`);
    reconnect();
    rpc("import", { url: address, entry: { app: "app_mint", publicServer: false } });
    rpc("reauth", { before: "stub" });
  }
  return {
    reconnect,
    accounts(): string[] {
      if (!socket) return linked;
      return JSON.parse(
        query(`select coalesce(json_agg(account_name order by account_name desc), '[]')
        from stub_executor_links where owner_id='${user}';`)
      );
    },
    disconnect(name: string) {
      if (name !== "Books" && name !== "Garden") throw Error();
      if (socket)
        query(`delete from stub_executor_links where owner_id='${user}'
        and account_name='${name}';`);
      linked = linked.filter((item) => item !== name);
    },
    prepare(digest: string) {
      if (socket) rpc("prepare", { digest });
      else approval = digest;
    },
    approve(digest: string) {
      if (socket) rpc("approve", { digest });
      else if (approval !== digest) throw Error();
      approval = undefined;
    },
    read: (): string[] => (socket ? Object.keys(rpc("read").imports) : saved),
    add(url: string) {
      if (socket) rpc("import", { url, entry: { app: "app_leaf", publicServer: false } });
      saved.push(url);
    },
    forget(url: string) {
      if (socket) rpc("forget", { url });
      saved = saved.filter((key) => key !== url);
    },
  };
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const focused = (page: Page, name: string) =>
  button(page, name).evaluate((el) => el === document.activeElement);

for (const width of [390, 768, 1280, 1440]) {
  test(`local hub recovery, cancellation and scoped removal at ${width}`, async () => {
    const otherAddress = "https://fern.example.org/mcp";
    const store = personalStore(address);
    const alternate = personalStore(otherAddress);
    const stores = { Executor: store, ContextForge: alternate };
    const leaf = "https://leaf.example.org/mcp";
    let hub: Extract<Hub, keyof typeof stores> = "Executor";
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
        if (change.op === "switch") {
          if (change.hub !== "Executor" && change.hub !== "ContextForge") throw Error();
          hub = change.hub;
        } else if (change.op === "forget") {
          if (expired[hub] || !stores[hub].read().includes(change.address)) throw Error();
          stores[hub].forget(change.address);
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
      const renewal = Promise.withResolvers<void>();
      let delayRenewal = false;
      let firstRead = true;
      await page.exposeFunction("localAccountHub", async (request: Parameters<Manage>[0]) => {
        if (firstRead) {
          firstRead = false;
          await gate.promise;
          // A late successful response must not re-open the old account.
          return { hub: "ContextForge", revision: "late", expired: false, imports: [otherAddress] };
        }
        if (delayRenewal && request?.change.op === "rotate") {
          const updated = await manage(request);
          await renewal.promise;
          return updated;
        }
        return manage(request);
      });
      function names(key: string) {
        if (key === leaf) return ["Seeds"];
        if (hub === "ContextForge") return ["Woods"];
        const accounts = store.accounts();
        return changes.includes("rotate") ? accounts.toReversed() : accounts;
      }
      await page.exposeFunction("localExecutor", (command: Record<string, unknown>) => {
        if (expired[hub]) throw Error();
        const keys = stores[hub].read();
        if (command.op === "list") {
          return {
            services: keys.map((key) => ({
              key,
              name: key === leaf ? "Leaf" : hub === "Executor" ? "Mint" : "Fern",
              permissions: "Ask before each call",
              accounts: names(key).map((name) => ({ name, id: name, lastUsed: null })),
            })),
          };
        }
        if (hub !== "Executor") throw Error();
        const account = command.account;
        const adding = command.op === "import" && command.service === leaf && !keys.includes(leaf);
        const removing =
          command.op === "disconnect" &&
          command.service === address &&
          keys.includes(address) &&
          typeof account === "string" &&
          store.accounts().includes(account);
        if (!adding && !removing) throw Error();
        const challenge = command.challenge ?? crypto.randomUUID();
        const digest = JSON.stringify([revision, command.op, command.service, account, challenge]);
        if (!command.challenge) {
          store.prepare(digest);
          return { challenge };
        }
        store.approve(digest);
        if (removing) store.disconnect(account);
        else {
          store.add(leaf);
          revision = crypto.randomUUID();
        }
        return {};
      });
      await page.clock.install();
      await page.addScriptTag({ content: script });
      await page.getByText("Loading account hub…").waitFor();
      await page.clock.fastForward(16000);
      await page.getByText(/Couldn’t load your hub/).waitFor();
      await button(page, "Reload hub").press("Enter");
      await page.waitForSelector("button:focus");
      expect(await focused(page, "Reload hub")).toBe(true);
      await button(page, "Reload hub").press("Enter");
      await page.getByText(/Access expired/).waitFor();
      gate.resolve();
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
        await page.keyboard.press("Shift+Tab");
        expect(await focused(page, "Confirm")).toBe(true);
        await page.keyboard.press("Tab");
        expect(await focused(page, "Cancel")).toBe(true);
        await page.keyboard.press("Tab");
        expect(await focused(page, "Confirm")).toBe(true);
        await page.keyboard.press("Space");
        await page.getByRole("dialog").waitFor({ state: "hidden" });
      }
      await confirm("Reconnect Executor");
      await page.getByText("Books").waitFor();
      expect(await page.getByRole("article").count()).toBe(2);
      expect(await page.getByRole("article").locator("strong").allTextContents()).toEqual([
        "Garden",
        "Books",
      ]);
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
        await page.screenshot({ path: `/tmp/bc16review${width}.png` });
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
        await page.screenshot({ path: `/tmp/bc16list${width}.png`, fullPage: true });
      expect(await page.getByRole("article").locator("strong").allTextContents()).toEqual([
        "Books",
        "Garden",
      ]);
      const books = page.getByRole("article").filter({ hasText: "Books" });
      await books.getByRole("button", { name: "Disconnect" }).press("Enter");
      await page.waitForSelector('[role="alert"]:focus');
      expect(await page.getByRole("alert").textContent()).toContain("Mint · Books");
      await page.keyboard.press("Tab");
      expect(await focused(page, "Yes, allow once")).toBe(true);
      await page.keyboard.press("Space");
      await page.getByText("Account disconnected.").waitFor();
      await books.waitFor({ state: "detached" });
      expect(store.accounts()).toEqual(["Garden"]);
      expect(alternate.accounts()).toEqual(["Garden", "Books"]);
      await confirm("Renew access");
      await page.getByText("Access renewed.").waitFor();
      await page.getByText("Garden").waitFor();
      expect(await page.getByRole("article").count()).toBe(1);
      expect(store.read()).toEqual([address]);
      revision = crypto.randomUUID();
      await confirm(remove);
      await page.getByText(/Couldn’t confirm the change/).waitFor();
      expect(await focused(page, "Reload hub")).toBe(true);
      expect(store.read()).toEqual([address]);
      await button(page, "Reload hub").press("Enter");
      await confirm(remove);
      await page.getByText("Server removed from Tempo.").waitFor();
      expect(await page.locator("h2:focus").textContent()).toBe("Executor");
      expect(store.read()).toEqual([]);
      await confirm("Reconnect Executor");
      await page.getByText("No personal servers saved here.").waitFor();
      await page.getByText("Reconnected.").waitFor();
      async function propose(url: string) {
        // A key press can finish before the browser delivers its prompt.
        await Promise.all([
          page.waitForEvent("dialog").then((dialog) => dialog.accept(url)),
          button(page, "Add MCP server").press("Enter"),
        ]);
      }
      await propose("https://unlisted.example.org/mcp");
      await page.getByText(/Couldn’t verify/).waitFor();
      expect(store.read()).toEqual([]);
      await propose(leaf);
      await button(page, "Cancel").press("Enter");
      expect(store.read()).toEqual([]);
      await propose(leaf);
      await page.waitForSelector('[role="alert"]:focus');
      revision = crypto.randomUUID();
      await button(page, "Yes, allow once").press("Enter");
      await page.getByText(/Couldn’t verify/).waitFor();
      expect(store.read()).toEqual([]);
      const oldList = await button(page, "Add MCP server").elementHandle();
      await button(page, "Refresh servers").press("Enter");
      await oldList!.waitForElementState("hidden");
      await button(page, "Add MCP server").waitFor();
      await propose(leaf);
      await page.waitForSelector('[role="alert"]:focus');
      await button(page, "Yes, allow once").press("Enter");
      await page.getByText("Seeds").waitFor();
      expect(await page.locator("h2:focus").textContent()).toBe("Executor");
      await page.getByText("Server added.").waitFor();
      expect(store.read()).toEqual([leaf]);
      await confirm("Renew access");
      await page.getByText("Access renewed.").waitFor();
      await page.getByText("Seeds").waitFor();
      delayRenewal = true;
      await confirm("Renew access");
      await page.getByText("Updating access…").waitFor();
      expect(await button(page, "Refresh servers").isDisabled()).toBe(true);
      expect(await page.locator("[inert][aria-busy=true]").count()).toBe(1);
      await page.clock.fastForward(16000);
      await page.getByText(/Couldn’t confirm the change/).waitFor();
      expect(await focused(page, "Reload hub")).toBe(true);
      await button(page, "Reload hub").press("Enter");
      await page.getByText("Hub refreshed.").waitFor();
      renewal.resolve();
      await page.getByText("Seeds").waitFor();
      await confirm(`Remove server ${leaf}`);
      await page.getByText("No personal servers saved here.").waitFor();
      expect(await page.getByRole("article").count()).toBe(0);
      expect(changes).toEqual([
        "reconnect",
        "rotate",
        "switch",
        "reconnect",
        "forget",
        "switch",
        "rotate",
        "forget",
        "reconnect",
        "rotate",
        "rotate",
        "forget",
      ]);
      expect(store.read()).toEqual([]);
    } finally {
      await page.close();
    }
  }, 20000);
}

function settingsBundle(workspace = false, invite = false) {
  const component = invite
    ? 'import {BetaEntry} from "../../lib/insforge/beta-entry"; import {Executor} from "../flow/Executor"; import {Context} from "../flow/ui"; createRoot(document.body).render(<BetaEntry access="approved"><Context.Provider value={{}}><Executor/></Context.Provider></BetaEntry>);'
    : workspace
    ? 'import {Executor} from "../flow/Executor"; import {Context} from "../flow/ui"; createRoot(document.body).render(<Context.Provider value={{}}><Executor/></Context.Provider>);'
    : 'import {LocalAccountSettings} from "./AccountRecovery"; createRoot(document.body).render(<LocalAccountSettings/>);';
  // Bundle in the web workspace, isolated from other suites' module mocks.
  const bundle = spawnSync(
    [
      process.execPath,
      "-e",
      `
    const result = await Bun.build({
      entrypoints: ["./components/settings/account-recovery.fixture.tsx"],
      define: {"process.env.NODE_ENV": '"production"'},
      plugins: [{
        name: "local-settings",
        setup(builder) {
          // BetaEntry asks Next for the path. An address it does not own shows the children.
          builder.onResolve({filter: /^next[/]navigation$/}, () => ({path: "navigation", namespace: "stub"}));
          builder.onLoad({filter: /.*/, namespace: "stub"}, () => ({
            loader: "js", contents: 'export const usePathname = () => "/none"; export const useRouter = () => ({}); export const useSearchParams = () => new URLSearchParams();',
          }));
          builder.onLoad({filter: /account-recovery[.]fixture[.]tsx$/}, () => ({
            loader: "tsx",
            contents: 'import {createRoot} from "react-dom/client"; ' + ${JSON.stringify(component)},
          }));
        }
      }]
    });
    await Bun.write(Bun.stdout, result.outputs[0]);
  `,
    ],
    { cwd: web }
  );
  if (!bundle.success) throw Error(bundle.stderr.toString());
  return bundle.stdout.toString();
}

async function settingsControls(page: Page) {
  const source = settingsBundle();
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<html lang='en'><body></body></html>" })
  );
  // Install the same fixture once per page. Each navigation still starts a fresh
  // document and React root without resending the full bundle for every reload.
  await page.addInitScript({
    content: `document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = ${JSON.stringify(css)};
      document.head.append(style);
      const script = document.createElement("script");
      script.textContent = ${JSON.stringify(source)};
      document.body.append(script);
    }, { once: true });`,
  });
  async function load() {
    await page.goto("https://local.example.org/settings/local-accounts");
  }
  async function accept(label: string) {
    await button(page, label).press("Enter");
    await page
      .getByRole("dialog", {
        name: label.startsWith("Remove server") ? "Remove server?" : label + "?",
      })
      .waitFor();
    expect(await focused(page, "Cancel")).toBe(true);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
  }
  return { load, accept };
}

for (const width of [390, 768, 1280, 1440]) {
  test(`local Settings keeps confirmed examples across reloads and isolates each hub at ${width}`, async () => {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(3000);
    try {
      const { load, accept } = await settingsControls(page);
      await load();
      await button(page, "Disconnect Books").waitFor();
      const tree = await page.getByRole("main").ariaSnapshot();
      expect(tree).toContain('heading "Connected accounts" [level=1]');
      expect(tree).toContain('region "Executor"');
      expect(tree).toContain('heading "Linked accounts" [level=3]');
      expect(tree).toContain('group "Garden"');
      expect(tree).toContain('group "Books"');
      expect(tree).toContain('heading "Personal MCP servers" [level=3]');
      expect(await page.locator('button[data-variant="default"]').allTextContents()).toEqual([
        "Renew access",
      ]);
      await page.keyboard.press("Tab");
      expect(await focused(page, "Reconnect Executor")).toBe(true);
      await page.keyboard.press("Tab");
      expect(await focused(page, "Renew access")).toBe(true);
      await page.keyboard.press("Enter");
      expect(await focused(page, "Cancel")).toBe(true);
      expect(await page.locator('button[data-variant="default"]').allTextContents()).toEqual([
        "Confirm",
      ]);
      await page.keyboard.press("Escape");
      expect(await focused(page, "Renew access")).toBe(true);
      await button(page, "Refresh servers").press("Enter");
      await page.getByText("Hub refreshed.").waitFor();
      expect(await focused(page, "Refresh servers")).toBe(true);
      await button(page, "Connect Orchard").press("Enter");
      await page.keyboard.press("Escape");
      expect(await focused(page, "Connect Orchard")).toBe(true);
      await accept("Connect Orchard");
      await accept("Choose Orchard");
      await accept("Disconnect Books");
      await accept("Add mint server");
      await accept("Renew access");
      await load();
      await button(page, "Connect Books").waitFor();
      await page.getByText("Selected account: Orchard").waitFor();
      const gap = await page
        .locator("main")
        .evaluate(
          (main) =>
            main.querySelector("h2")!.getBoundingClientRect().top -
            main.querySelector("p")!.getBoundingClientRect().bottom
        );
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(80);
      await button(page, "Disconnect Orchard").waitFor();
      await button(page, "Disconnect Garden").waitFor();
      await button(page, "Remove server " + address).waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
      expect(
        await page
          .locator("main button, main p, main bdi, main output")
          .evaluateAll((nodes) =>
            nodes.every((n) => parseFloat(getComputedStyle(n).fontSize) >= 18)
          )
      ).toBe(true);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      if (process.env.TEMPO_ACCOUNT_PICTURES === "1")
        await page.screenshot({ path: "/tmp/bc16settings" + width + ".png", fullPage: true });
      await button(page, "Pause Orchard").press("Enter");
      await page.keyboard.press("Shift+Tab");
      expect(await focused(page, "Confirm")).toBe(true);
      await page.keyboard.press("Escape");
      expect(await focused(page, "Pause Orchard")).toBe(true);
      await page.getByText("Selected account: Orchard").waitFor();
      await accept("Pause Orchard");
      expect(await page.locator(":focus").textContent()).toBe("Linked accounts");
      await page.getByText("No account selected.").waitFor();
      await accept("Choose Garden");
      await accept("Renew access");
      await load();
      await page.getByText("Orchard is paused.").waitFor();
      expect(await button(page, "Choose Orchard").count()).toBe(0);
      await page.getByText("Selected account: Garden").waitFor();
      // Six-hub tabs predate assignments. Opening a new hub must not copy any links.
      await page.evaluate(() => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        saved.records.length = 6;
        for (const record of saved.records) delete record.assignments;
        sessionStorage.setItem(key, JSON.stringify(saved));
      });
      await load();
      await accept("Use Microsoft MCP Gateway");
      await accept("Reconnect Microsoft MCP Gateway");
      await page.getByText("No accounts connected here.").waitFor();
      await page.getByText("No personal servers saved here.").waitFor();
      await accept("Connect Garden");
      await accept("Connect Books");
      await accept("Add mint server");
      await page.getByText(/Choose an account above/).waitFor();
      await accept("Choose Garden");
      await accept("Use Garden for mint");
      expect(await page.locator(":focus").textContent()).toBe("Personal MCP servers");
      await accept("Choose Books");
      await accept("Add fern server");
      await accept("Use Books for fern");
      await accept("Renew access");
      await accept("Pause access");
      await load();
      expect(await page.getByText(/Server account/).count()).toBe(0);
      await accept("Reconnect Microsoft MCP Gateway");
      const mint = page.getByRole("group", { name: address });
      const fern = page.getByRole("group", { name: "https://fern.example.org/mcp" });
      await mint.getByText("Server account: Garden").waitFor();
      await fern.getByText("Server account: Books").waitFor();
      const savedTab = () => page.evaluate(() => sessionStorage.getItem("tempo.local-accounts.v1"));
      const prior = await savedTab();
      await accept("Check mint with Garden");
      expect(await focused(page, "Check mint with Garden")).toBe(true);
      await mint.getByText(/mint would use Garden on Microsoft MCP Gateway/).waitFor();
      expect(await savedTab()).toBe(prior);
      await button(page, "Back to accounts").press("Space");
      expect(await page.locator(":focus").textContent()).toBe("Linked accounts");
      await button(page, "Back to hub").press("Enter");
      expect(await page.locator(":focus").textContent()).toBe("Microsoft MCP Gateway");
      if (process.env.TEMPO_ACCOUNT_PICTURES === "1")
        await page.screenshot({ path: "/tmp/bc16assigned" + width + ".png", fullPage: true });
      const clearGarden = "Clear assignments for Garden";
      await button(page, clearGarden).press("Enter");
      const review = page.getByRole("dialog");
      await review.getByText(/Stop using Garden for mint on Microsoft MCP Gateway/).waitFor();
      expect(await review.textContent()).not.toContain("fern");
      expect(await focused(page, "Cancel")).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (process.env.TEMPO_ACCOUNT_PICTURES === "1")
        await page.screenshot({ path: "/tmp/bc16clear" + width + ".png" });
      await page.keyboard.press("Escape");
      expect(await focused(page, clearGarden)).toBe(true);
      expect(await savedTab()).toBe(prior);
      await button(page, "Use Books for mint").press("Enter");
      await page.getByRole("dialog").getByText(/instead of Garden/).waitFor();
      await page.keyboard.press("Escape");
      expect(await focused(page, "Use Books for mint")).toBe(true);
      await accept("Pause " + address);
      expect(await button(page, "Check mint with Garden").count()).toBe(0);
      expect(await page.getByText(/Local check passed/).count()).toBe(0);
      expect(await button(page, "Use Books for mint").count()).toBe(0);
      await accept("Pause https://fern.example.org/mcp");
      await page.getByText(/All servers are paused/).waitFor();
      await accept("Pause Garden");
      await load();
      await mint.getByText("No account assigned.").waitFor();
      await fern.getByText("Server account: Books").waitFor();
      await accept("Reconnect " + address);
      await accept("Use Books for mint");
      await accept("Clear mint account");
      await mint.getByText("No account assigned.").waitFor();
      await accept("Use Books for mint");
      await accept("Remove server " + address);
      await load();
      await accept("Add mint server");
      await mint.getByText("No account assigned.").waitFor();
      await accept("Disconnect Books");
      await load();
      await fern.getByText("No account assigned.").waitFor();
      await accept("Use Envoy AI Gateway");
      await accept("Reconnect Envoy AI Gateway");
      await page.getByText("No accounts connected here.").waitFor();
      await button(page, "Jump to accounts").press("Space");
      expect(await page.locator(":focus").textContent()).toBe("Linked accounts");
      await page.keyboard.press("Tab");
      expect(await focused(page, "Connect Garden")).toBe(true);
      await accept("Connect Garden");
      await accept("Choose Garden");
      await accept("Clear selection");
      await load();
      await page.getByText("No account selected.").waitFor();
      await accept("Pause Garden");
      await page.getByText(/All accounts are paused/).waitFor();
      await button(page, "Jump to servers").press("Enter");
      expect(await page.locator(":focus").textContent()).toBe("Personal MCP servers");
      await page.keyboard.press("Tab");
      expect(await focused(page, "Refresh servers")).toBe(true);
      await accept("Add mint server");
      await accept("Add fern server");
      await accept("Pause " + address);
      expect(await page.locator(":focus").textContent()).toBe("Personal MCP servers");
      const grant = () =>
        page.evaluate(() => {
          const saved = JSON.parse(sessionStorage.getItem("tempo.local-accounts.v1")!);
          return saved.records[5].grant; // Envoy retains its v1 slot.
        });
      const before = await grant();
      await accept("Renew access");
      expect((await grant()) !== before).toBe(true);
      await accept("Pause access");
      await load();
      expect(await page.getByText(/mint.example|fern.example|Garden/).count()).toBe(0);
      await accept("Reconnect Envoy AI Gateway");
      await page.getByText("Garden is paused.").waitFor();
      await button(page, "Pause https://fern.example.org/mcp").waitFor();
      await button(page, "Reconnect " + address).waitFor();
      await page.getByRole("group", { name: address }).getByText("Server paused.").waitFor();
      if (process.env.TEMPO_ACCOUNT_PICTURES === "1")
        await page.screenshot({ path: "/tmp/bc16paused" + width + ".png", fullPage: true });
      await accept("Reconnect " + address);
      await load();
      await accept("Pause " + address);
      await accept("Remove server " + address);
      await load();
      await accept("Add mint server");
      await button(page, "Pause " + address).waitFor();
      await accept("Pause " + address);
      await accept("Use Executor");
      await button(page, "Pause " + address).waitFor();
      await page.getByText("Selected account: Garden").waitFor();
      await accept("Use MCPJungle");
      await page.getByText(/Reconnect to see this hub/).waitFor();
      await accept("Reconnect MCPJungle");
      await page.getByText("No accounts connected here.").waitFor();
      await accept("Connect Orchard");
      await accept("Choose Orchard");
      await accept("Connect Garden");
      await accept("Connect Books");
      await page.getByText("All example accounts are linked.").waitFor();
      await accept("Add mint server");
      expect(await page.locator(":focus").textContent()).toBe("Personal MCP servers");
      await accept("Add fern server");
      await page.getByText("All example servers are saved.").waitFor();
      await accept("Pause Garden");
      await accept("Disconnect Garden");
      await accept("Connect Garden");
      await load();
      await button(page, "Choose Garden").waitFor();
      await page.getByText("Selected account: Orchard").waitFor();
      await accept("Use Executor");
      await page.getByText("Orchard is paused.").waitFor();
      await accept("Reconnect Orchard");
      await page.getByText("Selected account: Garden").waitFor();
      await accept("Choose Orchard");
      await button(page, "Add fern server").waitFor();
      // Another view renewed the grant while the removal was being reviewed.
      await button(page, "Remove server " + address).press("Enter");
      await page.evaluate(() => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        sessionStorage.setItem(key, JSON.stringify({ ...saved, revision: crypto.randomUUID() }));
      });
      await button(page, "Confirm").press("Enter");
      await page.getByText(/Couldn’t confirm the change/).waitFor();
      await page.getByText(/changed during review/).waitFor();
      await button(page, "Reload hub").press("Enter");
      await button(page, "Remove server " + address).waitFor();
      await accept("Pause access");
      await load();
      await page.getByText(/Reconnect to see this hub/).waitFor();
      expect(await page.getByText(/Orchard|mint.example/).count()).toBe(0);
      await accept("Reconnect Executor");
      await page.getByText("Selected account: Orchard").waitFor();
      await button(page, "Remove server " + address).waitFor();
      await accept("Use ToolHive");
      await accept("Reconnect ToolHive");
      await page.getByText("No accounts connected here.").waitFor();
      await accept("Connect Garden");
      await accept("Choose Garden");
      await accept("Add fern server");
      await accept("Add mint server");
      await accept("Remove server " + address);
      await load();
      await page.getByText("Selected account: Garden").waitFor();
      await button(page, "Remove server https://fern.example.org/mcp").waitFor();
      await button(page, "Add mint server").waitFor();
      await accept("Disconnect Garden");
      await page.getByText("No accounts connected here.").waitFor();
      await accept("Connect Garden");
      await page.getByText("No account selected.").waitFor();
      await accept("Use Docker MCP Gateway");
      await accept("Reconnect Docker MCP Gateway");
      await page.getByText("No accounts connected here.").waitFor();
      await page.getByText("No personal servers saved here.").waitFor();
      await accept("Connect Books");
      await accept("Use Executor");
      await page.getByText("Selected account: Orchard").waitFor();
      await accept("Remove server " + address);
      await load();
      await page.getByText("No personal servers saved here.").waitFor();
      await button(page, "Connect Books").waitFor();
      await button(page, "Disconnect Orchard").press("Enter");
      await page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw Error("Unavailable");
        };
      });
      await button(page, "Confirm").press("Enter");
      await page.getByText(/Couldn’t confirm the change/).waitFor();
      await page.getByText(/couldn’t save the examples/).waitFor();
      await button(page, "Reload hub").press("Enter");
      await button(page, "Disconnect Orchard").waitFor();
      // A five-hub tab predates saved server pauses.
      await load();
      await page.evaluate(() => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        saved.records.length = 5;
        for (const record of saved.records) delete record.pausedServers;
        sessionStorage.setItem(key, JSON.stringify(saved));
      });
      await load();
      await accept("Add mint server");
      await accept("Pause " + address);
      await load();
      await button(page, "Reconnect " + address).waitFor();
      await accept("Remove server " + address);
      // A four-hub tab predates individual account pauses.
      await load();
      await page.evaluate(() => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        saved.records.length = 4;
        for (const record of saved.records) delete record.paused;
        sessionStorage.setItem(key, JSON.stringify(saved));
      });
      await load();
      await page.getByText("Selected account: Orchard").waitFor();
      await accept("Pause Garden");
      await load();
      await page.getByText("Garden is paused.").waitFor();
      await accept("Reconnect Garden");
      // Earlier three-hub tabs retain their account links on the first new write.
      await load();
      await page.evaluate(() => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        saved.records.length = 3;
        for (const record of saved.records) delete record.selected;
        sessionStorage.setItem(key, JSON.stringify(saved));
      });
      await load();
      await accept("Choose Garden");
      await load();
      await page.getByText("Selected account: Garden").waitFor();
      await button(page, "Disconnect Orchard").waitFor();
      // A stale association cannot silently grant access, even if the server still exists.
      const good = await page.evaluate(() => sessionStorage.getItem("tempo.local-accounts.v1")!);
      await page.evaluate(({ good, address }) => {
        const saved = JSON.parse(good);
        saved.records[0].imports = [address];
        saved.records[0].assignments = { [address]: "Books" };
        sessionStorage.setItem("tempo.local-accounts.v1", JSON.stringify(saved));
      }, { good, address });
      await load();
      await page.getByRole("alert").waitFor();
      expect(await page.getByRole("button").allTextContents()).toEqual(["Reload hub"]);
      await page.evaluate((good) => sessionStorage.setItem("tempo.local-accounts.v1", good), good);
      await button(page, "Reload hub").press("Enter");
      await page.getByText("Selected account: Garden").waitFor();
      // Never restore a selection that contradicts a saved pause.
      const conflicting = await page.evaluate(() => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        saved.records[0].paused = ["Garden"];
        sessionStorage.setItem(key, JSON.stringify(saved));
        return sessionStorage.getItem(key);
      });
      await load();
      await page.getByRole("alert").waitFor();
      expect(await page.getByRole("button").allTextContents()).toEqual(["Reload hub"]);
      expect(await page.evaluate(() => sessionStorage.getItem("tempo.local-accounts.v1"))).toBe(
        conflicting
      );
      await page.evaluate(() => sessionStorage.setItem("tempo.local-accounts.v1", "invalid"));
      await load();
      await page.getByRole("alert").waitFor();
      expect(await page.getByRole("button").allTextContents()).toEqual(["Reload hub"]);
      expect(await page.evaluate(() => sessionStorage.getItem("tempo.local-accounts.v1"))).toBe(
        "invalid"
      );
      await page.getByText(/Nothing was overwritten/).waitFor();
      expect(await page.getByRole("link", { name: "Back to integrations" }).getAttribute("href"))
        .toBe("/settings/integrations");
    } finally {
      await page.close();
    }
  }, 30000);

  test(`review active server moves on an upgraded tab at ${width}`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(3000);
    try {
      const { load, accept } = await settingsControls(page);
      const review = page.getByRole("dialog");
      const mint = page.getByRole("group", { name: address });
      const fern = page.getByRole("group", { name: "https://fern.example.org/mcp" });
      const savedTab = () => page.evaluate(() => sessionStorage.getItem("tempo.local-accounts.v1"));
      await load();
      await accept("Connect Orchard");
      await accept("Choose Orchard");
      // Upgrade a ten-hub tab without borrowing the selected Executor account.
      await page.evaluate(() => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        saved.records.length = 10;
        sessionStorage.setItem(key, JSON.stringify(saved));
      });
      await accept("Use Kuadrant MCP Gateway");
      await accept("Reconnect Kuadrant MCP Gateway");
      await page.getByText("No accounts connected here.").waitFor();
      await page.getByText("No personal servers saved here.").waitFor();
      await accept("Connect Garden");
      await accept("Connect Books");
      await accept("Choose Garden");
      await accept("Add mint server");
      await accept("Add fern server");
      await accept("Use Garden for mint");
      await accept("Use Garden for fern");
      await accept("Choose Books");
      const move = "Move active servers from Garden to Books";
      const beforeMove = await savedTab();
      await button(page, move).press("Space");
      await review.getByText(/mint.example.org.*fern.example.org/).waitFor();
      expect(await review.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      if (process.env.TEMPO_ACCOUNT_PICTURES === "1")
        await page.screenshot({ path: "/tmp/bc16move" + width + ".png" });
      await page.keyboard.press("Escape");
      expect(await focused(page, move)).toBe(true);
      expect(await savedTab()).toBe(beforeMove);
      await button(page, move).press("Enter");
      await review.waitFor();
      // A server paused during review must prevent the whole move, even at the same revision.
      await page.evaluate((address) => {
        const key = "tempo.local-accounts.v1";
        const saved = JSON.parse(sessionStorage.getItem(key)!);
        saved.records[10].pausedServers = [address];
        sessionStorage.setItem(key, JSON.stringify(saved));
      }, address);
      const pausedTab = await savedTab();
      await button(page, "Confirm").press("Enter");
      await page.getByRole("alert").filter({ hasText: /changed during review/ }).waitFor();
      expect(await savedTab()).toBe(pausedTab);
      expect(await focused(page, "Reload hub")).toBe(true);
      await button(page, "Reload hub").press("Enter");
      await accept(move);
      expect(await page.locator(":focus").textContent()).toBe("Linked accounts");
      expect(await button(page, move).count()).toBe(0);
      await accept("Renew Books");
      await accept("Renew access");
      await accept("Pause access");
      await load();
      await accept("Reconnect Kuadrant MCP Gateway");
      await mint.getByText("Server account: Garden").waitFor();
      await mint.getByText("Server paused.").waitFor();
      await fern.getByText("Server account: Books").waitFor();
      await accept("Reconnect " + address);
      await accept("Use Books for mint");
      await accept("Choose Garden");
      await accept("Move active servers from Books to Garden");
      await load();
      await mint.getByText("Server account: Garden").waitFor();
      await fern.getByText("Server account: Garden").waitFor();
      await accept("Remove server " + address);
      await load();
      await button(page, "Add mint server").waitFor();
      await accept("Check fern with Garden");
      await accept("Use Executor");
      await page.getByText("Selected account: Orchard").waitFor();
      await page.getByText("No personal servers saved here.").waitFor();
    } finally {
      await page.close();
    }
  }, 30000);
}

test("the invite surface asks for no address that its proxy closes", async () => {
  const source = settingsBundle(false, true);
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const asked: string[] = [];
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route("**/*", (route) => {
      const { pathname } = new URL(route.request().url());
      asked.push(pathname);
      if (pathname === "/settings/local-accounts") return route.fulfill({ status: 404, body: "Not found" });
      return pathname === "/api/connect/executor"
        ? route.fulfill({ json: {} })
        : route.fulfill({ contentType: "text/html", body: "<html lang='en'><body></body></html>" });
    });
    await page.goto("https://local.example.org/settings/integrations");
    // The build of the app fills these in.
    await page.addScriptTag({ content: "window.process = {env: {}};" });
    await page.addScriptTag({ content: source });
    await page.getByRole("heading", { name: "Executor", exact: true }).waitFor();
    // The other request of this screen has gone out by then, so a probe would have too.
    await page.waitForTimeout(300);
    expect(asked).toContain("/api/connect/executor");
    expect(asked).not.toContain("/settings/local-accounts");
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
}, 20000);

test("preview Settings round trip and isolated grant renewal with the keyboard", async () => {
  // Render Workspace integrations and check the page gate used by its HEAD request.
  const integrations = settingsBundle(true);
  const preview = spawnSync([process.execPath, "-e", `
    import {mock} from "bun:test";
    mock.module("./components/settings/AccountRecovery", () => ({LocalAccountSettings: () => null}));
    const {default: Page} = await import("./app/settings/local-accounts/page.tsx");
    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "preview";
    delete process.env.TEMPO_LOCAL_ACCOUNTS;
    Page();
  `], { cwd: web });
  if (!preview.success) throw Error(preview.stderr.toString());
  const source = settingsBundle();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(4000);
  try {
    await page.route("**/*", (route) =>
      route.request().url().endsWith("/api/connect/executor")
        ? route.fulfill({ json: {} })
        : route.fulfill({ contentType: "text/html", body: "<html lang='en'><body></body></html>" })
    );
    async function enter() {
      const probe = page.waitForResponse(response =>
        response.request().method() === "HEAD" && response.url().endsWith("/settings/local-accounts"));
      await page.addScriptTag({ content: integrations });
      expect((await probe).ok()).toBe(true);
      await page.getByRole("link", { name: "Try connected accounts with local examples" }).press("Enter");
      await page.waitForURL("https://local.example.org/settings/local-accounts");
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: source });
    }
    async function confirm(label: string) {
      await button(page, label).press("Space");
      await page.getByRole("dialog").waitFor();
      expect(await focused(page, "Cancel")).toBe(true);
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    }
    await page.goto("https://local.example.org/settings/integrations");
    await enter();
    await confirm("Connect Orchard");
    await confirm("Choose Garden");
    await confirm("Add mint server");
    await confirm("Use Garden for mint");
    await page.getByRole("link", { name: "Back to integrations" }).press("Enter");
    await page.waitForURL("**/settings/integrations");
    await page.evaluate(() => {
      const key = "tempo.local-accounts.v1";
      const saved = JSON.parse(sessionStorage.getItem(key)!);
      saved.records.length = 7;
      for (const record of saved.records) delete record.accountGrants;
      sessionStorage.setItem(key, JSON.stringify(saved));
    });
    await enter();
    await page.getByText("Ready in this tab.").waitFor();
    await confirm("Use AgentGateway");
    await confirm("Reconnect AgentGateway");
    await page.getByText("No accounts connected here.").waitFor();
    await page.getByText("No personal servers saved here.").waitFor();
    await confirm("Connect Books");
    await page.evaluate(() => {
      const key = "tempo.local-accounts.v1";
      const saved = JSON.parse(sessionStorage.getItem(key)!);
      saved.records.length = 8;
      sessionStorage.setItem(key, JSON.stringify(saved));
    });
    await page.getByRole("link", { name: "Back to integrations" }).press("Enter");
    await page.waitForURL("**/settings/integrations");
    await enter();
    await confirm("Use Apache APISIX");
    await confirm("Reconnect Apache APISIX");
    await page.getByText("No accounts connected here.").waitFor();
    await confirm("Connect Orchard");
    await confirm("Choose Orchard");
    await confirm("Add mint server");
    await confirm("Use Orchard for mint");
    await confirm("Renew Orchard");
    await confirm("Pause access");
    await confirm("Reconnect Apache APISIX");
    await confirm("Check mint with Orchard");
    await page.getByText(/mint would use Orchard on Apache APISIX/).waitFor();
    // Even if storage changes without a new revision, a paused server cannot pass review.
    await button(page, "Check mint with Orchard").press("Enter");
    await page.getByRole("dialog").waitFor();
    await page.evaluate((address) => {
      const key = "tempo.local-accounts.v1";
      const saved = JSON.parse(sessionStorage.getItem(key)!);
      saved.records[8].pausedServers = [address];
      sessionStorage.setItem(key, JSON.stringify(saved));
    }, address);
    await button(page, "Confirm").press("Space");
    await page.getByRole("alert").filter({ hasText: /Couldn’t check the saved assignment/ }).waitFor();
    expect(await focused(page, "Reload hub")).toBe(true);
    await button(page, "Reload hub").press("Enter");
    await page.getByText("Server paused.").waitFor();
    expect(await button(page, "Check mint with Orchard").count()).toBe(0);
    await confirm("Remove server " + address);
    await confirm("Use AgentGateway");
    await button(page, "Disconnect Books").waitFor();
    await confirm("Use Apache APISIX");
    await page.getByText("No personal servers saved here.").waitFor();
    // A nine-hub tab gains an empty slot, without copying accounts or assignments.
    await page.evaluate(() => {
      const key = "tempo.local-accounts.v1";
      const saved = JSON.parse(sessionStorage.getItem(key)!);
      saved.records.length = 9;
      sessionStorage.setItem(key, JSON.stringify(saved));
    });
    await confirm("Use Apache ShenYu");
    await confirm("Reconnect Apache ShenYu");
    await page.getByText("No accounts connected here.").waitFor();
    await confirm("Connect Garden");
    await confirm("Connect Books");
    await confirm("Choose Garden");
    await confirm("Add mint server");
    await confirm("Add fern server");
    await confirm("Use Garden for mint");
    await confirm("Use Garden for fern");
    await confirm("Choose Books");
    await confirm("Pause " + address);
    const clear = "Clear assignments for Garden";
    await button(page, clear).press("Enter");
    await page.getByRole("dialog").getByText(/mint \(paused\) and fern/).waitFor();
    // Reject a changed assignment set even if a stale writer reused the revision.
    const changed = await page.evaluate((address) => {
      const key = "tempo.local-accounts.v1";
      const saved = JSON.parse(sessionStorage.getItem(key)!);
      saved.records[9].assignments[address] = "Books";
      sessionStorage.setItem(key, JSON.stringify(saved));
      return sessionStorage.getItem(key);
    }, address);
    await button(page, "Confirm").press("Space");
    await page.getByRole("alert").filter({ hasText: /changed during review/ }).waitFor();
    expect(await page.evaluate(() => sessionStorage.getItem("tempo.local-accounts.v1"))).toBe(changed);
    await button(page, "Reload hub").press("Enter");
    await confirm(clear);
    expect(await page.locator(":focus").textContent()).toBe("Linked accounts");
    await page.getByText("Books is assigned to mint (paused).").waitFor();
    await confirm("Use Books for fern");
    await confirm("Renew Books");
    await confirm("Clear assignments for Books");
    await page.getByRole("link", { name: "Back to integrations" }).press("Enter");
    await page.waitForURL("**/settings/integrations");
    await enter();
    await page.getByText("Selected account: Books").waitFor();
    await page.getByText("Server paused.").waitFor();
    expect(await page.getByText("No account assigned.").count()).toBe(2);
    expect(await page.getByRole("button", { name: /Clear assignments/ }).count()).toBe(0);
    await confirm("Reconnect " + address);
    await confirm("Remove server " + address);
    await confirm("Use Apache APISIX");
    await button(page, "Disconnect Orchard").waitFor();
    await confirm("Use Apache ShenYu");
    await button(page, "Add mint server").waitFor();
    await button(page, "Renew access").press("Space");
    await page.getByRole("dialog").waitFor();
    const switched = await page.evaluate(() => {
      const key = "tempo.local-accounts.v1";
      const saved = JSON.parse(sessionStorage.getItem(key)!);
      saved.hub = "Apache APISIX";
      sessionStorage.setItem(key, JSON.stringify(saved));
      return sessionStorage.getItem(key);
    });
    await button(page, "Confirm").press("Enter");
    await page.getByRole("alert").filter({ hasText: /changed during review/ }).waitFor();
    expect(await page.evaluate(() => sessionStorage.getItem("tempo.local-accounts.v1"))).toBe(switched);
    await button(page, "Reload hub").press("Enter");
    await page.getByRole("heading", { name: "Apache APISIX" }).waitFor();
    await confirm("Use Executor");
    await page.evaluate(() => {
      const saved = sessionStorage.getItem("tempo.local-accounts.v1")!;
      sessionStorage.setItem("before-renewal", saved);
    });
    await confirm("Renew Garden");
    expect(await page.locator(":focus").textContent()).toBe("Linked accounts");
    await page.getByText("Server account: Garden").waitFor();
    expect(await page.evaluate(() => {
      const before = JSON.parse(sessionStorage.getItem("before-renewal")!);
      const after = JSON.parse(sessionStorage.getItem("tempo.local-accounts.v1")!);
      const next = after.records[0].accountGrants.Garden;
      if (!next || next === before.records[0].accountGrants.Garden) return false;
      before.records[0].accountGrants.Garden = next;
      return JSON.stringify(before.records) === JSON.stringify(after.records);
    })).toBe(true);
    await confirm("Pause " + address);
    await page.getByText("Access paused.", { exact: true }).waitFor();
    expect(await page.getByText("Ready in this tab.").count()).toBe(0);
    await confirm("Reconnect " + address);
    await page.getByText("Ready in this tab.").waitFor();
    await confirm("Pause Garden");
    expect(await button(page, "Renew Garden").count()).toBe(0);
    await confirm("Reconnect Garden");
    await page.getByText("No account assigned.").waitFor();
    await page.evaluate(() => {
      const key = "tempo.local-accounts.v1";
      const saved = JSON.parse(sessionStorage.getItem(key)!);
      delete saved.records[0].accountGrants.Garden;
      sessionStorage.setItem(key, JSON.stringify(saved));
    });
    await button(page, "Refresh servers").press("Enter");
    await page.getByRole("alert").waitFor();
    expect(await focused(page, "Reload hub")).toBe(true);
    expect(await page.getByRole("button").allTextContents()).toEqual(["Reload hub"]);
  } finally {
    await page.close();
  }
}, 30000);
