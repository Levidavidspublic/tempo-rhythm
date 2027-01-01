import { createHash, createHmac } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { dirname } from "node:path";
import { connectKey } from "../../apps/web/lib/parts/agent-connect/server";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchChrome } from "../../tests/unit/launch-chrome";
import { SQL } from "bun";
import { agentLink } from "../../apps/web/lib/server/ops/agent-link";

const root = mkdtempSync(join(tmpdir(), "agents-"));
const run = (name: string, ...args: string[]) =>
  execFileSync(join(process.env.PG_BIN || "/usr/lib/postgresql/16/bin", name), args, { stdio: "pipe" });
const ctl = (...args: string[]) => run("pg_ctl", "-D", root + "/data", "-l", root + "/pg.log", "-w", ...args);
const connect = () => new SQL({ adapter: "postgres", path: root + "/.s.PGSQL.5432",
  database: "postgres", username: "postgres", max: 1 });
const uuid = () => crypto.randomUUID();
const one = uuid(), two = uuid();
const expires = new Date(Date.now() + 3600000).toISOString();

async function install(db: SQL) {
  const apply = async (path: string) => {
    try { await db.unsafe(await Bun.file(path).text()).simple(); }
    catch (e) { console.error(path); throw e; }
  };
  await apply("scripts/insforge-local/stub.sql");
  await db`set role project_admin`;
  for (const name of readdirSync("insforge/migrations").filter(n => n.endsWith(".sql")).sort()) {
    await apply("insforge/migrations/" + name);
  }
  if (!(await db`select to_regclass('public.ways_pages') as name`)[0].name)
    await apply("apps/web/lib/parts/ways/bridge.sql");
  await db`reset role`;
  await db`insert into auth.users(id,email,email_verified) values
    (${one},'first@example.invalid',true),(${two},'other@example.invalid',true)`;
  await db`update public.account_gate set approval_status='approved',is_active=true`;
}

const web = process.cwd() + "/apps/web";
async function bundle(ways: "0" | "1") {
  const build = await Bun.build({
    entrypoints: [web + "/app/connect-agent/page.tsx"],
    define: {
      "process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT": '"1"',
      "process.env.NEXT_PUBLIC_TEMPO_PART_WAYS": JSON.stringify(ways),
      "process.env.NODE_ENV": '"production"',
    },
    plugins: [{
      name: "mount",
      setup(builder) {
        builder.onResolve({ filter: /^(react(-dom)?(\/|$)|@\/)/ }, ({ path }) => ({
          path: path.startsWith("@/")
            ? [".ts", ".tsx"].map(end => web + path.slice(1) + end).find(existsSync)!
            : realpathSync(web + "/node_modules/" + path + (path.includes("/") ? ".js" : "/index.js")),
        }));
        // Bun's own search can miss files of a folder that its search for tests has listed before.
        builder.onResolve({ filter: /^\.\.?\// }, ({ path, importer }) => {
          const base = join(dirname(importer), path);
          const file = importer.startsWith(web) && [".ts", ".tsx"].map(end => base + end).find(existsSync);
          return file ? { path: file } : undefined;
        });
        // Next's loader belongs to its server. Here the part loads the same way, without it.
        builder.onResolve({ filter: /^next\/dynamic$/ }, () => ({ path: "dynamic", namespace: "stub" }));
        builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          loader: "js",
          contents: `import {createElement, lazy, Suspense} from "react";
            export default load => { const Part = lazy(load);
              return props => createElement(Suspense, null, createElement(Part, props)); }`,
        }));
        builder.onLoad({ filter: /connect-agent\/page\.tsx$/ }, async ({path}) => ({
          loader: "tsx",
          contents: `import {createRoot} from "react-dom/client";
            ${await Bun.file(path).text()}
            import {WritingContacts} from "@/components/coach-crisis/WritingContacts";
            createRoot(document.body).render(<><ConnectAgent/><WritingContacts/></>);`,
        }));
      },
    }],
  });
  return build.outputs[0].text();
}

async function walk() {
  const db = connect();
  await install(db);
  assert.equal((await db`show server_version_num`)[0].server_version_num.slice(0,2), "16");
  await db`set role project_admin`;
  await db`insert into public.account_preferences(user_id,tier) values (${one},50),(${two},50)
    on conflict(user_id) do update set tier=50`;
  const rpc: Rpc = async (name, { u, h, op, a }) => {
    assert(["agent_link", "ways_link", "agent_connect"].includes(name));
    const [row] = await db.unsafe("select public." + name + "($1,$2,$3,$4::text::jsonb) as result",
      [u,h,op,JSON.stringify(a)]).catch(error => {
        console.error(name, op, error.code, error.routine);
        throw error;
      });
    return row.result;
  };
  const makeLink = async (u: string, rights: string[]) => (await rpc("ways_link", { u, h: null,
    op: "register", a: { program: "Codex", digest: uuid(), expires, rights } })).id as string;
  const link = await makeLink(one, ["read","change"]);
  const other = await makeLink(two, []);
  const requestFor = (op: string, args: object, u = one) => new Request("http://localhost/api/agent-link/owner", {
    method: "POST", headers: { "content-type": "application/json", "x-tempo-owner": u,
      "x-tempo-session": "1", "x-tempo-keys": "1" }, body: JSON.stringify({ op, link, ...args }),
  });
  const owner = (op: string, args: object, u = one) =>
    agentLink(requestFor(op,args,u), "owner", rpc, async () => u);
  const grant = async (rights: string[]) => {
    const result = await owner("make", { name: "Work", rights });
    assert.equal(result.status, 200);
    return result.json();
  };
  const strong = await grant(["change","read"]);
  const weak = await grant([]);
  const mcp = (token: string, name: string) => agentLink(new Request("http://localhost/api/agent-link/mcp", {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/call", params: { name } }),
  }), "mcp", rpc, async () => null);
  assert.equal((await owner("list", {}, two)).status,404);
  assert.equal((await owner("withdraw", { link: other, key: strong.id }, two)).status,404);
  assert.equal((await owner("make", { name: "Extra", rights: ["read"] , link: other }, two)).status,403);
  assert.equal((await mcp(weak.token,"read")).status,403);
  assert.equal((await mcp(weak.token,"inbox")).status,200);
  assert.equal((await mcp(strong.token,"read")).status,200);
  const listed = await (await owner("list",{})).json();
  assert(listed.keys.every((k: Input) => k.seen && k.created && !k.digest && !k.token));
  const sign = (token: string, text: string) => createHmac("sha256",
    createHash("sha256").update(token).digest()).update(text).digest("hex");
  const messageId = uuid();
  const post = (words: string, valid = true) => {
    const body = JSON.stringify({ message: { role: "ROLE_USER", messageId, parts: [{ data: { op: "change", words } }] } });
    const time = String(Date.now());
    return agentLink(new Request("http://localhost/api/agent-link/message:send", {
      method: "POST", body, headers: { "content-type": "application/a2a+json", authorization: "Bearer " + strong.token,
        "x-agent-time": time, "x-agent-signature": sign(valid ? strong.token : weak.token, "in." + time + "." + body) },
    }), "message:send", rpc, async () => null);
  };
  assert.equal((await post("Call home",false)).status,401);
  assert.equal((await post("x".repeat(33000))).status,413);
  assert.equal((await post("Call home")).status,200);
  assert.equal((await post("Call home")).status,409);
  assert.equal((await db`select id from public.tasks where user_id=${one} and title='Call home'`).length,1);
  assert.equal((await owner("withdraw",{ key: strong.id })).status,200);
  assert.equal((await mcp(strong.token,"read")).status,401);
  assert.equal((await post("Late")).status,401);
  console.log("Postgres 16 passed owner, rights, metadata, MCP, signature, size, replay and withdrawal");

  await rpc("ways_link", { u: one, h: null, op: "send", a: { id: link, words: "Check inbox" } });
  const event = (await db`select id from public.agent_letters where link=${link} and kind='send'`)[0].id;
  let token = "";
  let tries = 0;
  const receipts = new Set<string>();
  const peer = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const raw = await req.text();
    const id = req.headers.get("idempotency-key");
    if (req.headers.has("authorization") || id !== event || JSON.parse(raw).event !== id ||
        req.headers.get("x-agent-signature") !== sign(token,"out." + req.headers.get("x-agent-time") + "." + raw))
      return new Response(null,{status:400});
    receipts.add(id);
    return new Response(null,{ status: ++tries === 1 ? 503 : 204 });
  } });
  const local = { origin: peer.url.origin, timeout: 2000, request };
  const send = (op: string, args: object) => connectKey(requestFor(op,args),"owner",rpc,async () => one,agentLink,local);
  const outbound = await (await send("make",{ name:"Notify", rights:[], address:peer.url.href })).json();
  token = outbound.token;
  assert.equal((await send("notify",{ key:outbound.id,event })).status,200);
  assert.equal((await send("notify",{ key:outbound.id,event })).status,409);
  assert.equal(tries,2);
  assert.equal(receipts.size,1);
  peer.stop(true);
  console.log("Signed outgoing retry passed with one receiver receipt");

  const server = Bun.serve({ hostname:"127.0.0.1",port:0,fetch(req) {
    if (new URL(req.url).pathname === "/api/agent-link/owner") return agentLink(req,"owner",rpc,async () => one);
    return new Response('<meta name="viewport" content="width=device-width"><body></body>',{
      headers: { "content-type": "text/html" },
    });
  } });
  const browser = await launchChrome({ headless:true });
  try {
    const page = await browser.newPage({ viewport: { width:390, height:800 } });
    page.setDefaultTimeout(8000);
    await page.route("**/*",route => new URL(route.request().url()).origin === server.url.origin ?
      route.continue() : route.abort());
    await page.goto(server.url.href);
    await page.addScriptTag({ type:"module", content:await bundle("0") });
    await page.locator("summary").filter({hasText:"Agent keys"}).click();
    const field = page.getByLabel("Key name");
    await field.fill("I want to kill myself");
    for (const number of ["101","1201"]) await page.locator('a[href="tel:' + number + '"]').first().waitFor();
    await field.fill("Pocket");
    await page.getByText("Make key",{exact:true}).click();
    await page.getByText("Hide key",{exact:true}).click();
    const item = page.locator("article").filter({hasText:"Pocket"});
    await item.getByText("Withdraw key").click();
    await item.getByText(/Withdrawn/).first().waitFor();
    assert.equal(await page.getByText("Hide key").count(),0);
    console.log("390px Connect an agent passed help, make, hide, list and withdraw");
  } finally { await browser.close(); server.stop(true); }
  await db.unsafe(await Bun.file("insforge/undo/agent_connect.sql").text()).simple();
  await db.close();
}

assert.equal(process.env.NODE_ENV,"test");
assert.equal(process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT,"1");
run("initdb", "-D", root + "/data", "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
ctl("-o", "-k " + root + " -h '' -p 5432", "start");
try { await walk(); } finally { ctl("-m", "fast", "stop"); }
