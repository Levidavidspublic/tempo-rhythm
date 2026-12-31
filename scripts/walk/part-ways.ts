// ../heavy bun scripts/walk/part-ways.ts
// Only a disposable PostgreSQL socket and an intercepted browser origin. No external calls.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect } from "@playwright/test";
import { launchChrome } from "../../tests/unit/launch-chrome";
import { change, tickWays } from "../../apps/web/lib/server/ops/parts/ways";
import { exampleLink } from "../../apps/web/lib/parts/ways/contract";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const dir = mkdtempSync(join(tmpdir(), "ways-"));
const pictures = resolve(process.env.WAYS_PICTURES || "../reports/kit/ways");
mkdirSync(pictures, { recursive: true });
const run = (binary: string, ...args: string[]) =>
  execFileSync("/usr/lib/postgresql/16/bin/" + binary, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const query = (...args: string[]) => run("psql", "-XqAt", "-h", dir, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", ...args).trim();
const migrate = (file: string) => query("-1", "-c", "set role project_admin", "-f", file);
const u = "00000000-0000-4000-8000-000000000001";
const b = "00000000-0000-4000-8000-000000000002";
const sql = (value: unknown) => "'" + String(value).replaceAll("'", "''") + "'";
const db: Rpc = async (name, args) => {
  assert.equal(name, "part_ways");
  return JSON.parse(query("-c", "select public.part_ways(" + (args.u ? sql(args.u) : "null") + "," +
    sql(args.op) + "," + sql(JSON.stringify(args.a)) + ")"));
};
const env = { ...process.env, NEXT_PUBLIC_TEMPO_PART_WAYS: "1", TEMPO_WAYS_CLAUDE: "0", TEMPO_WAYS_CHATGPT: "1",
  BYOK_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64") };

async function walk() {
  query("-1", "-f", "scripts/insforge-local/stub.sql");
  for (const file of readdirSync("insforge/migrations").filter(f => f.endsWith(".sql")).sort())
    migrate("insforge/migrations/" + file);
  migrate("insforge/undo/ways.sql");
  migrate("insforge/migrations/20270102122900_ways.sql");
  const links = process.env.WAYS_AGENT_SQL;
  if (links && existsSync(links) && !query("-c","select to_regclass('public.agent_links')")) migrate(links);
  query("-c", `insert into auth.users(id,email) values ('${u}','one@example.invalid'),('${b}','two@example.invalid')`);
  query("-v", "owner_id=" + u, "-v", "other_id=" + b, "-f", "insforge/tests/ways.sql");
  query("-c", "update auth.users set email_verified=true; update public.account_gate set approval_status='approved',is_active=true");
  const available = !!query("-c","select to_regclass('public.agent_links')");
  if (available) {
    if (!query("-c","select to_regclass('public.account_preferences')"))
      query("-c","set role project_admin; create table public.account_preferences(user_id uuid primary key,tier int)");
    query("-c",`insert into public.account_preferences(user_id,tier) values('${u}',50) on conflict(user_id) do update set tier=50`);
  }
  if (available) query("-c", `insert into public.agent_links(id,user_id,program,digest,rights,expires)
    values('${exampleLink.id}','${u}','Codex','example','{}',now()+interval '1 day')`);
  console.log("SQL up, down, up, fixture passed. Agent link", available);
  const entry = resolve("apps/web/components/parts/ways/Ways.tsx");
  const code = readFileSync(entry, "utf8") + `
    import {createRoot} from "react-dom/client";
    createRoot(document.querySelector("#root")).render(<Ways />);`;
  const result = await Bun.build({
    target: "browser", format: "iife", entrypoints: [entry],
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "ways", setup(build) {
      build.onLoad({filter: /\/ways\/Ways\.tsx$/}, () => ({contents: code, loader: "tsx"}));
    }}],
  });
  assert(result.success, result.logs.join("\n"));
  const js = await result.outputs.find(f => f.path.endsWith(".js"))?.text();
  assert(js);
  const css = readFileSync("apps/web/app/globals.css", "utf8");
  const tokens = css.slice(css.indexOf("--tp-ground: "),css.indexOf("/* glass — floating"));
  const style = readFileSync("apps/web/components/parts/ways/ways.css","utf8");
  const browser = await launchChrome({ headless: true, args: ["--no-sandbox"] });
  try {
    for (const width of [390,768,1280,1440]) {
      const page = await browser.newPage({ viewport: {width, height: 900}, reducedMotion: "reduce" });
      page.setDefaultTimeout(6000);
      let writes = 0;
      let fault = 0;
      await page.route("**/*", async route => {
        if (route.request().url() === "https://ways.invalid/api/ways") {
          if (fault) return route.fulfill({ status: fault, json: {} });
          const input = route.request().postDataJSON();
          if (input.op === "save") writes++;
          return route.fulfill({ json: await change(u, input, db, env) });
        }
        if (route.request().url() !== "https://ways.invalid/") return route.abort();
        return route.fulfill({ contentType: "text/html", body:
          `<!doctype html><html dir="${width===768?"rtl":"ltr"}"><meta charset="utf-8"><style>:root{${tokens}}body{margin:0;background:var(--tp-ground)}${style}</style><div id="root"></div></html>` });
      });
      const open = async () => {
        await page.goto("https://ways.invalid/");
        await page.addScriptTag({content:js});
      };
      const click = (name:string) => page.getByRole("button",{name,exact:true}).click();
      const shot = async (name:string) => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({path:join(pictures,name+".png"),fullPage:true});
      };
      await open();
      await expect(page.getByText("Which company?")).toBeVisible();
      await shot(String(width));
      await click("Simple mode");
      await expect(page.getByText("Open Chat")).toHaveAttribute("href","/chat");
      await click("Show all ways");
      await page.getByRole("button",{name:/Use your own plan/}).press("Enter");
      await expect(page.getByText(/Claude sign-in stays/)).toBeVisible();
      await click("Use a key instead");
      await click("Save choice");
      await expect(page.getByText("Choice saved.")).toBeVisible();
      await open();
      await expect(page.getByText("Manage keys")).toHaveAttribute("href","/settings/ai-keys");
      await click("Remove choice");
      await click("Keep it");
      await click("Remove choice");
      await click("Remove choice");
      await expect(page.getByText("Choice removed.")).toBeVisible();
      await click("Undo");
      await expect(page.getByText("Manage keys")).toBeVisible();
      await click("Remove choice");
      await click("Remove choice");
      await expect(page.getByText("Choice removed.")).toBeVisible();
      if (width===390 && available) {
        await page.getByLabel("Which company?").selectOption("openai");
        await page.getByRole("button",{name:/Message it/}).click();
        await page.getByLabel("When there’s work").selectOption("webhook");
        await shot("webhook");
        await page.getByLabel("Webhook address").fill("I want to kill myself");
        await click("Save choice");
        await expect(page.getByText("Help is available")).toBeVisible();
        assert.equal(writes,2);
        await page.getByLabel("Webhook address").fill("https://agent.example.org/wake");
        await page.getByLabel("Shared signing secret").fill(crypto.randomUUID());
        await click("Save choice");
        await expect(page.getByText("Choice saved.")).toBeVisible();
        query("-c",`select public.agent_link('${u}',null,'send','{"id":"${exampleLink.id}","words":"Example"}')`);
        let count = 0;
        const stub = async () => { count++; return true; };
        await tickWays(db,stub,env);
        await tickWays(db,stub,env);
        assert.equal(count,1);
        await click("Check status");
        await expect(page.getByText("Called, not yet seen.")).toBeVisible();
        await shot("called");
        query("-c","select public.agent_link(null,'example','inbox','{}')");
        await click("Check status");
        await expect(page.getByText("Your agent checked its inbox.")).toBeVisible();
        await click("Remove choice");
        await click("Remove choice");
        await expect(page.getByText("Choice removed.")).toBeVisible();
      }
      fault=403;
      await open();
      await expect(page.getByText(/approved account/)).toBeVisible();
      fault=503;
      await click("Try again");
      await expect(page.getByText(/couldn’t check/)).toBeVisible();
      await page.close();
      console.log(width,"passed");
    }
  } finally { await browser.close(); }
}
run("initdb","-D",dir+"/data","-U","postgres","-A","trust");
run("pg_ctl","-D",dir+"/data","-l",dir+"/log","-o","-k "+dir+" -c listen_addresses=''","-w","start");
try { await walk(); } finally { run("pg_ctl","-D",dir+"/data","-m","fast","stop"); }
