// ../heavy bun scripts/walk/part-accounts.ts
// Only a disposable database on a local socket. No provider, sign-in or paid call.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { accounts } from "../../apps/web/lib/server/ops/parts/accounts";

const pg = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
const dir = mkdtempSync(join(tmpdir(), "tempo-accounts-"));
const data = join(dir, "data");
const path = process.env.ACCOUNTS_PICTURES ?? join(dir, "pictures");
mkdirSync(path, { recursive: true });
const run = (name: string, ...args: string[]) =>
  execFileSync(join(pg, name), args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const flags = [
  "-X",
  "-qAt",
  "-v",
  "ON_ERROR_STOP=1",
  "-h",
  dir,
  "-U",
  "postgres",
  "-d",
  "postgres",
];
const q = (...args: string[]) => run("psql", ...flags, ...args).trim();
const u = "00000000-0000-4000-8000-000000000001";
const r = crypto.randomUUID(),
  g = crypto.randomUUID(),
  j = crypto.randomUUID();
const literal = (arg: unknown) => "'" + JSON.stringify(arg).replaceAll("'", "''") + "'";
const sql = (op: unknown, a: unknown) =>
  "select public.part_accounts('" +
  u +
  "'," +
  literal(op).replace(/^'"|"'$/g, "'") +
  "," +
  literal(a) +
  "::jsonb)";
const db = async (_: string, { op, a }: Record<string, unknown>) => JSON.parse(q("-c", sql(op, a)));

async function walk() {
  const files = readdirSync("insforge/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort();
  q("-1", "-f", "scripts/insforge-local/stub.sql");
  for (const file of [
    ...files.map((f) => "insforge/migrations/" + f),
    "insforge/undo/20270101030700_accounts.sql",
    "insforge/migrations/20270101030700_accounts.sql",
  ])
    q("-1", "-c", "set role project_admin", "-f", file);
  q(
    "-c",
    `insert into auth.users(id,email) values ('${u}','one@example.invalid'),('00000000-0000-4000-8000-000000000002','two@example.invalid')`
  );
  q("-f", "insforge/tests/20270101030700_accounts.sql");
  console.log("SQL up, down, up and two people passed");
  q(
    "-c",
    `insert into public.account_preferences(user_id,tier) values('${u}',50);
 insert into public.rooms(id,user_id,title) values('${r}','${u}','Study');
 insert into public.room_agents(id,user_id,room_id,handle,display_name,kind) values('${g}','${u}','${r}','lead','Lead','builtin');
 insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_ciphertext,secret_hint)
 select gen_random_uuid(),'${u}','anthropic','Sample','https://example.invalid','["practice"]','invented-ciphertext','end'||i from generate_series(1,2) i`
  );
  const base = resolve("apps/web");
  const entry = join(dir, "entry.js");
  await Bun.write(
    entry,
    `import {createRoot} from "${base}/node_modules/react-dom/client";
   import {createElement} from "${base}/node_modules/react";
   import Accounts from "${base}/components/parts/accounts/Accounts.tsx";
   import {discardWork} from "${base}/lib/self/discard.ts";
   import {clearTabState} from "${base}/lib/tab-state.ts";
   window.addEventListener("signOut", () => discardWork("${u}"));
   window.addEventListener("clearTab", () => clearTabState(sessionStorage));
   createRoot(document.querySelector("main")).render(createElement(Accounts));`
  );
  const built = await Bun.build({
    entrypoints: [entry],
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!built.success) throw new Error(built.logs.join("\n"));
  const styles = [
    "packages/ui/src/theme/tempo-flow-tokens.css",
    "apps/web/app/globals.css",
    "apps/web/components/flow/flow.css",
  ]
    .map((file) => readFileSync(file, "utf8"))
    .join("\n")
    .replace(/@import[^;]+;/g, "");
  let expired = false;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/api/parts/accounts") {
        if (expired) return Response.json({}, { status: 403 });
        const out = await accounts(u, await req.json(), db, async () => true);
        assert(!JSON.stringify(out).includes("invented-ciphertext"));
        return Response.json(out, {
          status: "error" in out ? (out.error === "plan" ? 403 : 400) : 200,
        });
      }
      if (url.pathname === "/app.css")
        return new Response(styles, { headers: { "content-type": "text/css" } });
      const asset = built.outputs.find((f) => url.pathname.endsWith("." + f.path.split(".").pop()));
      if (asset)
        return new Response(asset, {
          headers: {
            "content-type": url.pathname.endsWith(".js")
              ? "text/javascript"
              : "text/css; charset=utf-8",
          },
        });
      return new Response(
        '<!doctype html><html data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/entry.css"><body class="tf" data-tempo-flow data-zen-theme="dark"><main></main><script type="module" src="/entry.js"></script>',
        { headers: { "content-type": "text/html; charset=utf-8" } }
      );
    },
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.on("pageerror", (err) => console.error(err.message));
    page.setDefaultTimeout(15000);
    await page.goto(server.url.href, { waitUntil: "networkidle" });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const field = page.getByLabel("Account name");
    const word = page.getByLabel("One word");
    await page.setViewportSize({ width: 390, height: 900 });
    for (const [i, name] of ["Work", "בית"].entries()) {
      await button("Name anthropic …end" + (i + 1)).press("Enter");

      await field.fill("I want to die");
      await expect(page.locator('a[href="tel:101"]')).toBeVisible();
      await expect(page.locator("form fieldset")).toBeHidden();
      await expect(button("Review account")).toHaveCount(0);
      await expect(button("Close")).toHaveCount(0);
      await expect(page.locator('a[href="tel:1201"]')).toHaveCount(1);
      await field.fill("I started cutting paper and cut again");
      await button("Close").click();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(field).toHaveValue("I started cutting paper and cut again");
      await field.fill(name);
      await page.getByLabel("One word").fill(i ? "Home" : "Tree");
      await button("Review account").press("Enter");
      await button("Check and save").press("Enter");
      await expect(button("Edit " + name)).toBeVisible();
    }
    await button("Choose for Study").click();
    await page.locator("select[name=account]").selectOption({ index: 1 });
    await page.getByLabel("Running jobs").selectOption("keep");
    await button("Review room").click();
    await button("Save room").click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText(/Rooms — Study/)).toBeVisible();
    const eligible = JSON.parse(q("-c", "select jsonb_agg(id) from public.account_profiles"));
    await button("Edit Work").click();
    await expect(field).toBeFocused();
    await field.fill("Office");
    const calls = await Promise.all(
      Array.from({ length: 20 }, async () => {
        const proc = Bun.spawn(
          [
            join(pg, "psql"),
            ...flags,
            "-c",
            sql("reserve", {
              room: r,
              agent: g,
              job: j,
              id: crypto.randomUUID(),
              eligible,
              maximum: 5,
              model: "practice",
              unknown: false,
            }),
          ],
          { stdout: "pipe" }
        );
        const out = await new Response(proc.stdout).text();
        assert.equal(await proc.exited, 0);
        return JSON.parse(out);
      })
    );
    assert.equal(calls.filter((c) => c.account).length, 5);
    assert.equal(q("-c", "select sum(held) from public.account_calls"), "25");
    console.log("20 concurrent calls, 5 accepted, $0.25 reserved. Paid spend $0.");
    await button("Review account").click();
    await button("Save account").click();

    await expect(button("Review account")).toBeVisible();
    await expect(field).toHaveValue("Office");
    await button("Review account").click();
    await button("Save account").click();
    await expect(button("Edit Office")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Accounts", exact: true })).toBeFocused();
    await button("Undo settings").click();
    await expect(button("Edit Work")).toBeVisible();
    for (const width of [390, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((rtl) => {
        document.documentElement.dir = rtl ? "rtl" : "ltr";
      }, width === 768);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ fullPage: true, path: join(path, width + ".png") });
    }
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Limit reached" })).toHaveCount(1);
    await page.evaluate(() => sessionStorage.setItem("tempo:accounts:draft:old", '{"name":"Old"}'));
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    const retained: string[] = [];
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const event of ["signOut", "clearTab", "expiry"]) {
        const start = Date.now();
        await page.clock.setFixedTime(start);
        await button("Choose for Study").click();
        await page.getByLabel("Per job").fill("17");
        await button("Cancel").click();
        await button("Edit Work").click();
        await field.fill("I want to die");
        await expect(page.getByRole("alert")).toHaveCount(1);
        assert.equal(await page.evaluate(() => sessionStorage.length), 2);
        if (event === "expiry") {
          await page.clock.setFixedTime(start + 7_200_000 - 1);
          await page.reload({ waitUntil: "networkidle" });
          await button("Edit Work").click();
          await expect(field).toHaveValue("I want to die");
          await expect(page.getByRole("alert")).toHaveCount(1);
          await button("Cancel").click();
          await button("Choose for Study").click();
          await expect(page.getByLabel("Per job")).toHaveValue("17");
          await expect(page.getByText("Unsaved changes in this tab.")).toBeVisible();
          await page.clock.setFixedTime(start + 7_200_000);
        } else {
          await page.evaluate((name) => window.dispatchEvent(new Event(name)), event);
          if (await page.evaluate(() => sessionStorage.length)) retained.push(width + " " + event);
        }
        await page.reload({ waitUntil: "networkidle" });
        await button("Edit Work").click();
        if ((await field.inputValue()) !== "Work") retained.push(width + " " + event + " account");
        await button("Cancel").click();
        await button("Choose for Study").click();
        if ((await page.getByLabel("Per job").inputValue()) === "17")
          retained.push(width + " " + event + " room");
        await button("Cancel").click();
        if (await page.evaluate(() => sessionStorage.length)) retained.push(width + " stored");
      }
    }
    assert.deepEqual(retained, []);
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await button("Edit Work").click();
      await field.fill("Office");
      await word.fill("Garden");
      await page.getByLabel("Per day").fill("81");
      const review = button("Review account");
      await word.press("Tab");
      await review.focus();
      await expect(review).toHaveCSS("color", "rgb(10, 24, 43)");
      await expect(review).toHaveCSS("outline-color", "rgb(156, 200, 238)");
      await expect(review).toHaveCSS("background-color", "rgb(156, 200, 238)");
      await review.hover();
      await expect(review).toHaveCSS("color", "rgb(10, 24, 43)");
      await expect(review).toHaveCSS("background-color", "rgb(156, 200, 238)");
      await review.click();
      expired = true;
      await button("Save account").click();
      await expect(page.getByText("Sign in to see your accounts.", { exact: true })).toBeVisible();
      expired = false;
      await expect(field).toHaveValue("Office");
      await expect(word).toHaveValue("Garden");
      q("-c", "update public.account_preferences set tier=20");
      await button("Save account").click();
      await expect(
        page.getByText("You can still read, stop and export.", { exact: true })
      ).toBeVisible();
      await expect(field).toHaveValue("Office");
      await expect(word).toHaveValue("Garden");
      q("-c", "update public.account_preferences set tier=50");
      await button("Cancel").click();
      await page.reload({ waitUntil: "networkidle" });
      await button("Edit Work").click();
      await expect(field).toHaveValue("Office");
      await expect(word).toHaveValue("Garden");
      await expect(page.getByLabel("Per day")).toHaveValue("81");
      await expect(page.getByText("Unsaved changes in this tab.")).toBeVisible();
      await field.fill("I want to die");
      await expect(page.getByRole("alert")).toHaveCount(1);
      await expect(page.locator("form fieldset")).toBeHidden();
      await expect(page.locator('a[href="tel:101"]')).toBeVisible();
      await expect(page.locator('a[href="tel:1201"]')).toBeVisible();
      await field.fill("I started cutting paper and cut again");
      await button("Close").click();
      await button("Review account").click();
      await button("Save account").click();
      await expect(button("Edit I started cutting paper and cut again")).toBeVisible();
      await button("Undo settings").click();
      await button("Edit Work").click();
      await expect(field).toHaveValue("Work");
      await expect(word).toHaveValue("Tree");
      await button("Cancel").click();
    }
    q("-c", "update public.account_preferences set tier=20");
    await page.reload({ waitUntil: "networkidle" });
    await expect(button("Edit Work")).toHaveCount(0);
    await expect(page.getByText("Export accounts")).toBeVisible();
    q("-c", "update public.account_preferences set tier=50");
    await page.reload({ waitUntil: "networkidle" });
    async function bindFirst(agent: string) {
      await button("Choose for Study").click();
      if (agent) await page.getByLabel("Choose for").selectOption(agent);
      const key = q("-c", "select id from public.account_profiles order by position limit 1");
      await page.locator("select[name=account]").selectOption(key);
      await page.getByLabel("Running jobs").selectOption("keep");
      await button("Review room").click();
      await button("Save room").click();
      await expect(button("Undo settings")).toBeVisible();
      assert.equal(q("-c", "select bindings->>'" + agent + "' from public.account_rooms"), key);
    }
    await bindFirst(g);
    await button("Remove").first().click();
    await button("Remove account").click();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
    for (const agent of ["", g]) {
      await bindFirst(agent);
      await button("Undo settings").click();
      await expect(button("Undo settings")).toHaveCount(0);
      assert.equal(q("-c", "select bindings->>'" + agent + "' from public.account_rooms"), "paused");
    }
    console.log("Passed", path);
  } finally {
    await browser.close();
    server.stop(true);
  }
}
run("initdb", "-D", data, "-U", "postgres", "-A", "trust");
run(
  "pg_ctl",
  "-D",
  data,
  "-o",
  "-k " + dir + " -c listen_addresses=''",
  "-l",
  join(dir, "log"),
  "-w",
  "start"
);
try {
  await walk();
} finally {
  run("pg_ctl", "-D", data, "-m", "fast", "stop");
}
