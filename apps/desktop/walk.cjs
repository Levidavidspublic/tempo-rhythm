// Local-only Electron smoke test. Run with Node from the workspace root.
// The web fixture uses Unix-domain sockets, so on Windows it runs inside WSL.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createInterface } = require("node:readline");
const { _electron, expect } = require("@playwright/test");
const beta = "http://localhost:3691";
fs.mkdirSync(path.join(__dirname, ".local-tests"), {recursive:true});
const output = fs.mkdtempSync(path.join(__dirname, ".local-tests", "walk-"));

// Reuse the web walk's database, synthetic mailbox and fake provider. Extract
// only its fixture definitions, server startup and teardown into a scratch module.
function fixture() {
  const source = fs.readFileSync("scripts/tempo-walk.ts", "utf8").replaceAll("\r\n", "\n");
  function section(start, end) {
    const a = source.indexOf(start), b = source.indexOf(end, a + 1);
    assert(a >= 0 && b > a, "Web fixture changed. Check its setup before running.");
    return source.slice(a, b);
  }
  const code = [
    section("import { firstUse", "const wanted ="),
    section("const root = mkdtempSync", "// Visit every fixed destination"),
    section("const reports = new Map", "/** Accepted proposal"),
    "let server; import { VERSION } from '../apps/web/lib/first-words';",
    section("const children: Bun.Subprocess", 'stage = "browser"'),
    `const user = server.users.get("a");
    await server.db\`insert into first_words(user_id,version) values (\${user.id},\${VERSION})\`;
    const send = (value) => process.stdout.write(JSON.stringify(value) + "\\n");
    send({email:user.email});
    for await (const line of console) {
      if (line === "stop") break;
      if (line === "mail") send({code:server.inbox.get(user.email)});
      if (line === "saved") {
        const rows = await server.db\`select id from notes where user_id=\${user.id} and body like '%Sketch the garden path%'\`;
        send({saved:rows.length});
      }
    }
    } finally {`,
    section("for (const child of children)", 'note("END "'), "}"
  ].join("\n").replaceAll('"./walk/', '"../../../scripts/walk/')
    .replaceAll('"../apps/', '"../../../apps/').replaceAll("'../apps/", "'../../../apps/")
    .replaceAll('"../packages/', '"../../../packages/');
  const temp = "apps/desktop/.local-tests/fixture-" + process.pid + ".ts";
  fs.writeFileSync(temp, code);
  const win = process.platform === "win32";
  const args = ["TEMPO_WALK_WEB_PORT=3691", "TEMPO_WALK_PG_PORT=56591",
    "TEMPO_WALK_INSFORGE_PORT=47591", "TEMPO_WALK_CONVEX_PORT=47592", "TEMPO_WALK_BUILT=1"];
  // WSL uses a separate Linux checkout with Linux dependencies.
  if (win) {
    assert(process.env.WALK_WSL_ROOT && process.env.WALK_WSL_BUN);
    const copy = require("node:child_process").spawnSync("wsl.exe",
      ["--cd", process.env.WALK_WSL_ROOT, "--", "tee", temp], { input: code, stdio: ["pipe","ignore","inherit"] });
    assert.equal(copy.status, 0);
  }
  const child = spawn(win ? "wsl.exe" : "env", win
    ? ["--cd", process.env.WALK_WSL_ROOT, "--", "env", ...args, "PG_BIN=/usr/lib/postgresql/16/bin", process.env.WALK_WSL_BUN, temp]
    : [...args, "bun", temp], { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function next(command) {
    if (command) child.stdin.write(command + "\n");
    while (true) {
      const line = await lines.next();
      if (line.done) throw Error("Fixture stopped");
      if (line.value.startsWith("{")) return JSON.parse(line.value);
    }
  }
  return { next, stop: () => child.stdin.end("stop\n") };
}

async function walk() {
  assert.equal(require("./dist/core/site.json"), beta, "Build for the local fixture first");
  const server = fixture();
  let desktop;
  try {
    const { email } = await server.next();
    console.log("Local fixture ready");
    desktop = await _electron.launch({
      executablePath: require("electron"),
      args: [`--user-data-dir=${path.join(output,"profile")}`, __dirname],
      timeout: 30000,
    });
    const page = await desktop.firstWindow();
    page.setDefaultTimeout(20000);
    const button = name => page.getByRole("button", { name, exact: true }).first();
    const shot = async name => {
      await page.waitForTimeout(500);
      await page.screenshot({path: path.join(output, name + ".png")});
      console.log("PASS", name);
    };
    const open = async route => {
      await page.goto(beta + route);
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
    };
    await page.waitForURL(url => url.origin === beta);
    assert.equal(await page.evaluate(() => window.tempoShell.platform),
      process.platform === "darwin" ? "mac" : process.platform === "win32" ? "win" : "linux");
    await page.goto(beta + "/sign-in?lang=en");
    await page.locator("input[type=email]").fill(email);
    await button("Request sign-in code").click();
    await page.locator("#otp-code").waitFor();
    const { code } = await server.next("mail");
    if (!code) throw Error("No synthetic mail");
    await page.locator("#otp-code").fill(code);
    await button("Verify code").click();
    await page.locator(".tf input[name=name]").fill("River");
    await button("Start my day").click();
    await page.locator("[data-screen=today] fieldset").waitFor();
    await open("/today");
    await shot("01-today");
    await open("/notes/new");
    await page.locator("input[name=title]").fill("Garden idea");
    await button("Start blank").click();
    await page.locator(".milkdown .ProseMirror").click();
    await page.keyboard.type("Sketch the garden path before planting herbs.");
    await button("Save page").click();
    await expect.poll(async () => (await server.next("saved")).saved).toBe(1);
    await shot("02-thought");
    await open("/chat");
    await button("New chat").click();
    await page.locator("[data-component=Composer] textarea").fill("Help me plan the garden.");
    await button("Send").click();
    await page.locator('.tp-msg[data-role="assistant"] .tp-msg__text').last().waitFor();
    await shot("03-coach");
    await open("/today");
    await page.locator(".topbar .exit").click();
    await page.locator("input[type=email]").waitFor();
    await page.goto(beta + "/today");
    await page.waitForURL(/\/sign-in/);
    await page.locator("input[type=email]").waitFor();
    await shot("04-signed-out");
  } finally {
    server.stop();
    await desktop?.close();
    console.log(output);
  }
}
walk().catch(error => {
  console.error(error.name, error.stack?.split("\n").filter(l => l.includes("walk.cjs")).join("\n"));
  process.exitCode = 1;
});
