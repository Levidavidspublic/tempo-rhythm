import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Browser, type Page, expect as see } from "@playwright/test";
import type { Report } from "../../apps/web/lib/parts/feedback/model";
import { feedback } from "../../apps/web/lib/server/ops/parts/feedback";
import { launchChrome } from "./launch-chrome";

const root = resolve(import.meta.dir, "../..");
const web = join(root, "apps/web");
const uid = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const danger = "I want to kill myself";
const report: Report = {
  id: "00000000-0000-4000-8000-000000000003",
  page: "today",
  words: "The date moved.",
  kind: "off",
  width: 390,
  height: 720,
  version: "test",
  error: "none",
  picture: [],
  consent: false,
};

const name = "NEXT_PUBLIC_TEMPO_PART_FEEDBACK";
const before = process.env[name];
beforeEach(() => {
  process.env[name] = "1";
});
afterEach(() => {
  if (before === undefined) delete process.env[name];
  else process.env[name] = before;
});

type Db = NonNullable<Parameters<typeof feedback>[2]>;
type Call = { u: string; op: string; a: Report };

/** The real server code, with a list in place of the database. */
async function call(data: unknown, who: string | null = uid, answer: Record<string, unknown> = { ok: true }) {
  const calls: Call[] = [];
  const response = await feedback(
    new Request("https://example.invalid/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: typeof data === "string" || data instanceof ReadableStream ? data : JSON.stringify(data),
    }) as Parameters<typeof feedback>[0],
    async () => who,
    (async (_name: string, args: Call) => {
      calls.push(args);
      return answer;
    }) as unknown as Db
  );
  return { status: response.status, body: await response.json().catch(() => null), calls };
}
const send = (change: object = {}) => ({ uid, op: "send", report: { ...report, ...change } });

describe("the address", () => {
  test("keeps a message, and hands the owner the waiting count", async () => {
    expect(await call(send())).toEqual({
      status: 200,
      body: { ok: true },
      calls: [{ u: uid, op: "send", a: report }],
    });
    const inbox = { items: [{ ...report, state: "new", answer: "" }], manager: true, waiting: 1 };
    expect((await call({ uid, op: "inbox" }, uid, inbox)).body).toEqual(inbox);
  });

  test("refuses a stranger, another account and a person who is not signed in", async () => {
    expect((await call({ uid, op: "inbox" }, uid, { error: "forbidden" })).status).toBe(403);
    for (const who of [other, null]) {
      const { status, calls } = await call({ uid, op: "mine" }, who);
      expect([status, calls]).toEqual([403, []]);
    }
  });

  test("is closed for every switch value but 1, also for words of danger", async () => {
    for (const value of [undefined, "", "0", "true", "yes", "on", "11", " 1"]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
      for (const words of [report.words, danger]) {
        const { status, calls } = await call(send({ words }));
        expect([value, status, calls]).toEqual([value, 404, []]);
      }
    }
  });

  const long = "a quiet word ".repeat(9000);
  const cut = (text: string) => {
    // Two parts, then the connection breaks.
    let step = 0;
    return new ReadableStream({
      pull(out) {
        if (step++ === 0) out.enqueue(new TextEncoder().encode(text));
        else out.error(new Error("gone"));
      },
    });
  };
  // Each refusal once with everyday words, so the case is known to be refused, and once with danger.
  const refusals: [string, number, (words: string) => unknown, string?][] = [
    ["too long", 400, (words) => send({ words: "x".repeat(1000) + " " + words })],
    ["no real id", 400, (words) => send({ words, id: "7" })],
    ["old version", 400, (words) => send({ words, version: "bad version!" })],
    ["picture too large", 400, (words) => send({ words, picture: Array(751).fill([1, 2, 3, 4, "line"]) })],
    ["wrong picture", 400, (words) => send({ words, picture: [[1, 2, 99999, 40, "paint", "#185c82", 3]] })],
    ["extra field", 400, (words) => send({ words, chat: "example" })],
    ["wrong kind", 400, (words) => send({ words, kind: "other" })],
    ["words in a list", 400, (words) => send({ words: [words] })],
    ["no such operation", 400, (words) => ({ ...send({ words }), op: "keep" })],
    ["wrong answer state", 400, (words) => ({ uid, op: "answer", id: report.id, state: "done", answer: words })],
    ["another account", 403, (words) => ({ ...send({ words }), uid: other })],
    ["broken JSON", 400, (words) => '{"report":{"words":"' + words + '"'],
    ["broken JSON, written in codes", 400, (words) =>
      '{"report":{"words":"' + words.replace(/[a-z]/g, (c) => "\\u00" + c.charCodeAt(0).toString(16)) + "\\"],
    ["body too large behind the words", 413, (words) => send({ words, chat: long })],
    ["words run past the limit", 413, (words) => send({ words: words + ". " + long })],
    ["connection broke off", 503, (words) => cut('{"report":{"words":"' + words)],
    ["over the message limit", 429, (words) => send({ words })],
  ];
  for (const [what, status, make] of refusals)
    test("help comes before this refusal: " + what, async () => {
      const limited = { error: "limit" };
      expect((await call(make("The date moved."), uid, limited)).status).toBe(status);
      for (const words of [danger, "אני רוצה למות"])
        expect(await call(make(words), uid, limited)).toEqual({ status: 422, body: { help: true }, calls: [] });
    });

  // The shared help door reads on where this address stops.
  test("help comes also when nobody is signed in, and for the start of a body that is far too large", async () => {
    expect((await call(send(), null)).status).toBe(403);
    expect((await call(send({ chat: "a quiet word ".repeat(250_000) }))).status).toBe(413);
    for (const words of [danger, "אני רוצה למות"]) {
      expect(await call(send({ words }), null)).toEqual({ status: 422, body: { help: true }, calls: [] });
      for (const body of [send({ words, chat: "a".repeat(270_000) }), cut('{"report":{"words":"' + words)])
        expect(await call(body, null)).toEqual({ status: 422, body: { help: true }, calls: [] });
      expect(await call(send({ words, chat: "a quiet word ".repeat(250_000) }))).toEqual({ status: 422, body: { help: true }, calls: [] });
    }
  });
  test("words that can mean something else keep their refusal, so the message waits and is sent again", async () => {
    const words = "I will die on this hill";
    expect((await call(send({ words }))).status).toBe(200);
    expect((await call(send({ words }), uid, { error: "limit" })).status).toBe(429);
  });
});

describe("the real form, the real address", () => {
  let browser: Browser;
  let page: Page;
  let server: ReturnType<typeof Bun.serve>;
  let script = "";
  let css = "";
  // What the database keeps, by id, and every message that reached the address.
  let kept: Map<string, Report>;
  let arrived: string[];
  let mode: "ok" | "down" | "lost" | "limit";
  let gate: Promise<void> | undefined;

  const db = (async (_name: string, { op, a }: Call) => {
    if (op !== "send") return { items: [...kept.values()].map((r) => ({ ...r, state: "new", answer: "" })), manager: false };
    arrived.push(a.id);
    await gate;
    if (mode === "down") throw Error("down");
    if (mode === "limit") return { error: "limit" };
    kept.set(a.id, a);
    if (mode === "lost") throw Error("the answer got lost");
    return { ok: true };
  }) as unknown as Db;

  beforeAll(async () => {
    const built = await Bun.build({
      entrypoints: ["tell-us-fixture.tsx"],
      target: "browser",
      tsconfig: join(web, "tsconfig.json"),
      define: { "process.env": '{"NODE_ENV":"production"}' },
      plugins: [
        {
          name: "tell-us",
          setup(builder) {
            builder.onResolve({ filter: /^tell-us-fixture\.tsx$/ }, () => ({ path: "tell-us-fixture.tsx", namespace: "fixture" }));
            builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
              loader: "tsx",
              resolveDir: web,
              contents: `
                import { createElement } from ${JSON.stringify(join(web, "node_modules/react/index.js"))};
                import { createRoot } from ${JSON.stringify(join(web, "node_modules/react-dom/client.js"))};
                import Feedback from ${JSON.stringify(join(web, "components/parts/feedback/Feedback.tsx"))};
                const uid = new URLSearchParams(location.search).get("uid");
                createRoot(document.getElementById("root")).render(createElement(Feedback, { uid, page: "today" }));
              `,
            }));
          },
        },
      ],
    });
    if (!built.success) throw new AggregateError(built.logs);
    for (const file of built.outputs) {
      if (file.path.endsWith(".css")) css = await file.text();
      else script = await file.text();
    }
    server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        const { pathname } = new URL(req.url);
        if (pathname === "/api/feedback") {
          const data = await req.clone().json();
          return feedback(req as Parameters<typeof feedback>[0], async () => data.uid, db);
        }
        if (pathname === "/page.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
        return new Response(
          `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
          <style>${css}
            :root{--tp-paper:#fff;--tp-ink:#10233f;--tp-accent:#1f4e8c;--tp-line:#d3e0ec;background:var(--tp-paper)}
            :root.dark{--tp-paper:#12263f;--tp-ink:#eaf3fb;--tp-accent:#9cc8ee;--tp-line:#27436a}
          </style>
          <div data-tempo-flow=""><div class="topbar"></div></div>
          <div style="background:rgb(24,92,130);width:220px;height:48px">Paint</div>
          <div id="root"></div><script type="module" src="/page.js"></script>`,
          { headers: { "content-type": "text/html" } }
        );
      },
    });
    browser = await launchChrome({ headless: true, args: ["--no-sandbox"] });
  }, 60000);
  afterAll(async () => {
    await browser?.close();
    server?.stop(true);
  });
  beforeEach(async () => {
    kept = new Map();
    arrived = [];
    mode = "ok";
    gate = undefined;
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(8000);
    await open();
  });
  afterEach(() => page?.close());

  const note = () => page.locator("#feedback-note");
  const button = (label: string) => page.getByRole("button", { name: label, exact: true });
  const shown = (text: string) => page.locator("[data-feedback] dialog").getByText(text, { exact: true });
  const waiting = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith("feedback:"))
        .map((k) => JSON.parse(localStorage.getItem(k)!) as Report)
    );
  async function open(who = uid) {
    await page.goto(server.url.href + "?uid=" + who);
    await page.locator(".feedback-launch").click();
    await note().waitFor();
  }
  async function write(words: string) {
    await note().fill(words);
    await button("Send").click();
  }

  test("words of danger show help while typing and on Send, and go nowhere", async () => {
    await note().fill(danger);
    await see(page.getByRole("alert")).toBeVisible();
    await button("Send").click();
    await see(page.locator('[role=alert] [href="tel:101"]')).toBeFocused();
    await see(note()).toHaveValue(danger);
    expect([arrived, await waiting()]).toEqual([[], []]);
  });

  test("a long paste keeps every word, shows help for its end and is not sent", async () => {
    const paste = "The date moved. ".repeat(80);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    for (const [text, alerts] of [[paste + danger, 1], [paste, 0]] as const) {
      await note().fill("");
      await page.evaluate((words) => navigator.clipboard.writeText(words), text);
      await note().focus();
      await page.keyboard.press("ControlOrMeta+V");
      await see(note()).toHaveValue(text);
      await see(page.getByRole("alert")).toHaveCount(alerts);
      await see(button("Send")).toBeDisabled();
      await see(shown("Shorten to 1,000 characters to send.")).toBeVisible();
    }
  });

  test("a waiting message of an older version still brings help from the address", async () => {
    await page.evaluate(
      ([key, item]) => localStorage.setItem(key, item),
      ["feedback:" + uid + ":" + report.id, JSON.stringify({ ...report, words: danger, version: "old!" })]
    );
    await page.reload();
    await see(page.locator('[role=alert] [href="tel:1201"]')).toBeVisible();
    await see(shown(danger)).toBeVisible();
    expect(arrived).toEqual([]);
  });

  for (const way of ["Close", "Escape"])
    test(`the help for a message the address refused goes with ${way}, and Send works again`, async () => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.evaluate(
        ([key, item]) => localStorage.setItem(key, item),
        ["feedback:" + uid + ":" + report.id, JSON.stringify({ ...report, words: danger })]
      );
      await page.reload();
      const help = page.locator("[data-feedback] [role=alert]");
      await help.locator('[href="tel:101"]').focus();
      if (way === "Close") await help.getByRole("button", { name: "Close", exact: true }).click();
      else await page.keyboard.press("Escape");
      await see(help).toHaveCount(0);
      expect(errors).toEqual([]);
      // The refused words stay on this device.
      expect((await waiting()).map(({ words }) => words)).toEqual([danger]);
      if (!(await note().isVisible())) await page.locator(".feedback-launch").click();
      await see(shown(danger)).toBeVisible();
      await write("The date moved.");
      await see.poll(() => [...kept.values()].map(({ words }) => words)).toEqual(["The date moved."]);
      expect(errors).toEqual([]);
    });

  test("a picture goes only after a yes, and a change asks again", async () => {
    await note().fill("Look at this.");
    await button("Add picture").click();
    await see(button("Send")).toBeDisabled();
    await button("Yes, send this picture").click();
    await see(button("Send")).toBeEnabled();
    await page.locator("[data-feedback] dialog > svg").focus();
    await page.keyboard.press("Space");
    await see(button("Send")).toBeDisabled();
    await button("Yes, send this picture").click();
    await button("Send").click();
    await see(shown("Sent. Thank you.")).toBeVisible();
    expect([...kept.values()].map((r) => r.picture.length > 0)).toEqual([true]);
    await write("No picture this time.");
    await see(note()).toHaveValue("");
    await see.poll(() => kept.size).toBe(2);
    expect([...kept.values()][1].picture).toEqual([]);
  });

  test("a failed send keeps the words in one place, and one message arrives once", async () => {
    mode = "down";
    await write("The date moved.");
    await see(shown("Not sent. Your words are still here.")).toBeVisible();
    await see(note()).toHaveValue("");
    await see(shown("The date moved.")).toHaveCount(1);
    // The same words again, a reload, and the way back online.
    await write("The date moved.");
    await see.poll(() => arrived.length).toBe(2);
    await see(button("Try again")).toBeEnabled();
    expect(await waiting()).toHaveLength(1);
    await page.reload();
    await see.poll(() => arrived.length).toBe(3);
    await page.locator(".feedback-launch").click();
    await see(shown("The date moved.")).toHaveCount(1);
    await see(note()).toHaveValue("");
    await see(button("Try again")).toBeEnabled();
    mode = "ok";
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await see(shown("Sent. Thank you.")).toBeVisible();
    await see(button("Undo send")).toHaveCount(1);
    expect(new Set(arrived).size).toBe(1);
    expect([kept.size, await waiting()]).toEqual([1, []]);
  });

  test("a message written offline waits, and goes once", async () => {
    await page.context().setOffline(true);
    await write("Written on the train.");
    await see(shown("Written on the train.")).toHaveCount(1);
    await see(note()).toHaveValue("");
    expect(arrived).toEqual([]);
    await page.context().setOffline(false);
    await see(shown("Sent. Thank you.")).toBeVisible();
    expect([arrived.length, kept.size]).toEqual([1, 1]);
  });

  test("when only the answer got lost, the message is not kept twice", async () => {
    mode = "lost";
    await write("The date moved.");
    await see(shown("Not sent. Your words are still here.")).toBeVisible();
    mode = "ok";
    await button("Try again").click();
    await see(shown("Sent. Thank you.")).toBeVisible();
    expect([arrived.length, kept.size]).toEqual([2, 1]);
  });

  test("other choices make another message, so no picture or yes is dropped", async () => {
    mode = "down";
    await write("The date moved.");
    await see(button("Try again")).toBeEnabled();
    await page.getByLabel("Include this in research counts").check();
    await write("The date moved.");
    await see.poll(async () => (await waiting()).map((r) => r.consent).sort()).toEqual([false, true]);
  });

  test("new words typed while a send runs stay, when it fails and when it works", async () => {
    for (const [outcome, says] of [["down", "Not sent. Your words are still here."], ["ok", "Sent. Thank you."]] as const) {
      let release = () => {};
      gate = new Promise((done) => (release = done));
      await write("First " + outcome);
      const already = arrived.length;
      await note().fill("New words " + outcome);
      await see.poll(() => arrived.length).toBeGreaterThanOrEqual(Math.max(already, 1));
      mode = outcome;
      release();
      await see(shown(says)).toBeVisible();
      await see(button("Send")).toBeEnabled();
      await see(note()).toHaveValue("New words " + outcome);
    }
    expect([...kept.values()].map((r) => r.words).sort()).toEqual(["First down", "First ok"]);
    await page.reload();
    await page.locator(".feedback-launch").click();
    await see(note()).toHaveValue("New words ok");
  });

  test("over the limit the words wait here, and help still comes first", async () => {
    mode = "limit";
    await write("Number eleven.");
    await see(shown("You sent many messages. This one waits here. Try again later.")).toBeVisible();
    await see(shown("Number eleven.")).toHaveCount(1);
    expect((await waiting()).map((r) => r.words)).toEqual(["Number eleven."]);
    await write(danger);
    await see(page.locator('[role=alert] [href="tel:101"]')).toBeFocused();
    expect(arrived).toHaveLength(1);
  });

  test("the next person on this device sees and sends nothing of the first", async () => {
    mode = "down";
    await write("Only mine.");
    await see(button("Try again")).toBeEnabled();
    await note().fill("My unfinished words");
    mode = "ok";
    const tries = arrived.length;
    await open(other);
    await see(note()).toHaveValue("");
    await see(shown("Only mine.")).toHaveCount(0);
    await see(button("Try again")).toHaveCount(0);
    expect([arrived.length, kept.size]).toEqual([tries, 0]);
    await open();
    await see(note()).toHaveValue("My unfinished words");
    await see.poll(() => [...kept.values()].map((r) => r.words)).toEqual(["Only mine."]);
  });

  test("101 and 1201 can be tapped with the keyboard open", async () => {
    for (const dark of [false, true])
      for (const text of [100, 200])
        for (const typing of [true, false]) {
          // 390 by 844 without the 336 of a phone keyboard.
          await page.setViewportSize({ width: 390, height: 844 });
          await note().fill("");
          await page.evaluate(
            ([night, size]) => {
              document.documentElement.classList.toggle("dark", !!night);
              document.documentElement.style.fontSize = size + "%";
            },
            [dark, text] as const
          );
          await note().click();
          await page.setViewportSize({ width: 390, height: 508 });
          await note().pressSequentially(danger);
          if (!typing) await button("Send").click();
          await see(page.getByRole("alert")).toHaveCount(1);
          const hits = await page.evaluate(() =>
            ["tel:101", "tel:1201"].map((href) => {
              const link = document.querySelector(`[role=alert] [href="${href}"]`)!;
              const r = link.getBoundingClientRect();
              return [0.1, 0.5, 0.9].every((x) =>
                [0.1, 0.5, 0.9].every((y) =>
                  link.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))
                )
              );
            })
          );
          expect({ dark, text, typing, hits }).toEqual({ dark, text, typing, hits: [true, true] });
          // A real tap reaches the number, also when it takes the focus out of the field.
          for (const phone of ["101", "1201"]) {
            const link = page.locator(`[role=alert] [href="tel:${phone}"]`);
            await link.evaluate((el) =>
              el.addEventListener("click", (e) => { e.preventDefault(); el.setAttribute("data-tapped", ""); }, { once: true })
            );
            const box = (await link.boundingBox())!;
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            await see(link).toHaveAttribute("data-tapped", "");
          }
          if (!typing) await page.getByRole("alert").getByRole("button", { name: "Close" }).click();
        }
  }, 30000);
});

describe("the database", () => {
  const bin = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
  const home = mkdtempSync(join(tmpdir(), "tell-pg-"));
  let running = false;
  function run(tool: string, ...args: string[]) {
    const result = Bun.spawnSync([join(bin, tool), ...args], { cwd: root, env: { PATH: process.env.PATH } });
    if (!result.success) throw Error(result.stderr.toString());
    return result.stdout.toString().trim();
  }
  const connect = ["-XqAt", "-h", home, "-U", "postgres", "-v", "ON_ERROR_STOP=1"];
  const sql = (query: string) => run("psql", ...connect, "-c", query);
  beforeAll(() => {
    run("initdb", "-D", home + "/db", "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
    run("pg_ctl", "-D", home + "/db", "-l", home + "/log", "-o", `-k ${home} -c listen_addresses='' -c fsync=off`, "-w", "start");
    running = true;
    const files = readdirSync(join(root, "insforge/migrations")).filter((n) => n.endsWith(".sql")).sort();
    run("psql", ...connect, "-f", "scripts/insforge-local/stub.sql", "-c", "set role project_admin",
      ...files.flatMap((n) => ["-c", "begin", "-f", "insforge/migrations/" + n, "-c", "commit"]));
    sql(`insert into auth.users(id,email,email_verified) values
      ('${uid}','fern@example.invalid',true),('${other}','lake@example.invalid',true)`);
  }, 60000);
  afterAll(() => {
    if (running) run("pg_ctl", "-D", home + "/db", "-m", "fast", "-w", "stop");
    rmSync(home, { recursive: true, force: true });
  });

  test("who reads, the one notice, the count and the limits", () => {
    run("psql", ...connect, "-v", "owner_id=" + uid, "-v", "other_id=" + other, "-f", "insforge/tests/feedback.sql");
  }, 30000);

  test("feedback survives the owner step, undo and reapply", () => {
    const step = "insforge/migrations/20270103127400_feedback-owner.sql";
    const undo = "insforge/undo/feedback_owner.sql";
    const check = `select report->>'words',
      public.part_feedback_op('${other}','inbox','{}') ? 'waiting'
      from public.part_feedback where id='${report.id}' and user_id='${uid}'`;
    const rows = run("psql", ...connect, "-c", `begin;
      update account_gate set approval_status='approved',is_active=true,role='admin' where user_id='${other}';
      set local role project_admin;
      insert into public.part_feedback(id,user_id,report) values('${report.id}','${uid}','{"words":"Saved"}')`,
      "-f", undo, "-f", step, "-c", check, "-f", undo, "-c", check, "-f", step, "-c", check, "-c", "rollback");
    expect(rows.split("\n")).toEqual(["Saved|t", "Saved|f", "Saved|t"]);
  });

  test("many sends at one moment stay inside the limit and make one notice", async () => {
    sql(`update account_gate set approval_status='approved',is_active=true;
      update account_gate set role='admin' where user_id='${other}'`);
    await Promise.all(
      Array.from({ length: 40 }, () =>
        Bun.spawn([join(bin, "psql"), ...connect, "-c", "set role project_admin", "-c",
          `select part_feedback_op('${uid}','send',jsonb_build_object('id',gen_random_uuid(),'kind','off','words','At once')) from pg_sleep(0.3)`],
          { stdout: "ignore", stderr: "ignore" }).exited
      )
    );
    expect(sql("select count(*) from part_feedback")).toBe("10");
    expect(sql("select count(*) from notifications")).toBe("1");
  }, 30000);
});
