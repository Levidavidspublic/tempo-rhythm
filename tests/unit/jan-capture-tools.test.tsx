import { spawnSync } from "bun";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect as see, type Browser, type Page } from "@playwright/test";
import { launchChrome } from "./launch-chrome";

const ROOT = join(import.meta.dir, "../..");
const WEB = join(ROOT, "apps/web");
const origin = "http://127.0.0.1";
const captureSource = () => readFileSync(join(WEB, "components/flow/Capture.tsx"), "utf8");
const doorSource = () => readFileSync(join(WEB, "components/parts/messages/Door.tsx"), "utf8");

test("switches stay exact and Capture does not name a part loader", () => {
  const capture = captureSource();
  const door = doorSource();
  expect(door).toContain('process.env.NEXT_PUBLIC_TEMPO_PART_MESSAGES === "1"');
  expect(door).toContain('lazy(() => import("./Messages"))');
  expect(capture).toContain('process.env.NEXT_PUBLIC_TEMPO_PART_STYLE !== "1"');
  expect(capture).toContain('import("../parts/style/Selection")');
  expect(capture).toContain("data-style-host");
  expect(capture).toContain("MessagesDoor");
  expect(capture).not.toMatch(/lazy/);
  expect(capture).not.toMatch(/from ["'].*parts\/messages\/Messages/);
  expect(capture).not.toMatch(/from ["'].*parts\/style\/Selection/);
});

test("help and medicine lines stay word for word on Capture", () => {
  const capture = captureSource();
  expect(capture).toContain("Your text stays here. It was not sent to the AI.");
  expect(capture).toContain("ReplyHelp");
  expect(capture).toContain("useHelpGate");
  const help = readFileSync(join(WEB, "components/coach-crisis/Help.tsx"), "utf8");
  const dose = readFileSync(join(WEB, "lib/ai/dose-lines.ts"), "utf8");
  expect(help).toContain("MEDICINE_LINES");
  expect(dose).toContain("If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.");
  expect(dose).toContain("For anything else about medicine, ask your doctor or pharmacist.");
});

async function bundle(flags: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "jan-capture-"));
  const entry = join(dir, "fixture.tsx");
  writeFileSync(
    entry,
    `
      import { createElement } from ${JSON.stringify(join(WEB, "node_modules/react"))};
      import { createRoot } from ${JSON.stringify(join(WEB, "node_modules/react-dom/client"))};
      import { calendar } from ${JSON.stringify(join(WEB, "lib/insforge/flow/dates"))};
      import { Capture } from ${JSON.stringify(join(WEB, "components/flow/Capture"))};
      import { Context } from ${JSON.stringify(join(WEB, "components/flow/ui"))};
      import { Drafts, openDrafts } from ${JSON.stringify(join(WEB, "components/flow/Pages"))};
      import { NoticeOwner } from ${JSON.stringify(join(WEB, "lib/first-words-client"))};
      import { LocaleProvider } from ${JSON.stringify(join(WEB, "components/providers/LocaleProvider"))};
      const cal = calendar("Asia/Jerusalem");
      const run = async (write, after) => { try { await write(); after?.(); } catch {} };
      const view = {
        cal, day: cal.date(), run, go() {}, screen: "dump", mock: false, uid: "owner",
        create: async () => "",
        client: { addPlan: async (_, rows) => rows.map((row) => row.id), list: async () => [] },
      };
      const root = createRoot(document.querySelector("main"));
      const drafts = openDrafts("owner");
      root.render(
        createElement(LocaleProvider, null,
          createElement(NoticeOwner.Provider, { value: "owner" },
            createElement(Context.Provider, { value: view },
              createElement(Drafts.Provider, { value: drafts }, createElement(Capture)))))
      );
    `,
  );
  const proc = spawnSync(
    [
      "bun",
      "build",
      entry,
      "--target=browser",
      "--define",
      `process.env=${JSON.stringify({ NODE_ENV: "production", ...flags })}`,
      "--outdir",
      dir,
      "--splitting",
    ],
    { cwd: ROOT, stdout: "pipe", stderr: "pipe" },
  );
  if (!proc.success) throw new Error(proc.stderr.toString());
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    if (name === "fixture.tsx") continue;
    files[`/${name}`] = readFileSync(join(dir, name), "utf8");
  }
  const js = files["/fixture.js"] ?? "";
  const css = files["/fixture.css"] ?? "";
  const mapChunk = Object.keys(files).find((name) => files[name]?.includes("Back to capture")) ?? "";
  rmSync(dir, { recursive: true, force: true });
  return { js, css, files, mapChunk };
}

type MapNode = {
  id: string;
  text: string;
  parent: string;
  colour: string;
  x: number;
  y: number;
  folded: boolean;
  link?: { kind: string; id: string };
};

function mapState() {
  return {
    version: 1,
    nodes: [] as MapNode[],
    cards: [] as { id: string; text: string; kind: string; state: string; bubble?: string }[],
    originals: [] as string[],
    undo: false,
    created: 0,
    history: [] as string[],
  };
}

async function openPage(
  browser: Browser,
  script: { js: string; css: string; files?: Record<string, string>; mapChunk?: string },
  width: number,
  opts: {
    messages?: "ok" | "fail" | "offline";
    map?: ReturnType<typeof mapState>;
    dropLinkReply?: boolean;
    holdSpeech?: boolean;
    blockMap?: boolean;
  } = {},
) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(10000);
  const map = opts.map ?? mapState();
  let mapTurn = Promise.resolve();
  await page.addInitScript(() => {
    class Fake {
      lang = "";
      onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      start() {
        (window as unknown as { __mic?: Fake }).__mic = this;
        if ((window as unknown as { __holdSpeech?: boolean }).__holdSpeech) return;
        queueMicrotask(() => {
          this.onresult?.({ results: [[{ transcript: "spoken tea" }]] });
          this.onresult?.({ results: [[{ transcript: "spoken tea" }]] });
          this.onend?.();
        });
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    const speech = window as unknown as {
      webkitSpeechRecognition: typeof Fake;
      SpeechRecognition: typeof Fake;
    };
    speech.webkitSpeechRecognition = Fake;
    speech.SpeechRecognition = Fake;
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    if (url === `${origin}/`)
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><html><body><main class='tf' data-tempo-flow></main><script type='module' src='/fixture.js'></script></body></html>",
      });
    const path = new URL(url).pathname;
    if (opts.blockMap && script.mapChunk && path === script.mapChunk) return route.abort();
    if (script.files?.[path])
      return route.fulfill({
        contentType: path.endsWith(".css") ? "text/css" : "text/javascript",
        body: script.files[path],
      });
    if (url.endsWith("/api/flow/coach") && request.method() === "POST")
      return route.fulfill({ json: { owner: "owner", version: "2026-12-27.2", allowed: true } });
    if (url.endsWith("/api/flow/capture") && request.method() === "POST") {
      const body = request.postDataJSON() as { op: string };
      if (body.op === "waiting") return route.fulfill({ json: { proposals: [], already: [] } });
      if (body.op === "undoable") return route.fulfill({ json: { proposals: [] } });
      return route.fulfill({ json: { proposals: [] } });
    }
    if (url.endsWith("/api/parts/messages") && request.method() === "POST") {
      if (opts.messages === "offline") return route.abort();
      if (opts.messages === "fail") return route.fulfill({ status: 500, json: { error: "unavailable" } });
      return route.fulfill({
        json: {
          links: [],
          items: [{ id: "m1", channel: "mail", body: "Buy oat milk", archived: false }],
          addresses: {},
        },
      });
    }
    if (url.endsWith("/api/flow/map") && request.method() === "POST") {
      const previous = mapTurn;
      let release = () => {};
      mapTurn = new Promise<void>((done) => {
        release = done;
      });
      await previous;
      try {
      const body = request.postDataJSON() as { op: string; text?: string; id?: string; kind?: string; version?: number };
      if (body.op !== "read" && body.version !== map.version)
        return route.fulfill({ status: 409, json: { error: "stale" } });
      if (body.op === "read")
        return route.fulfill({
          json: { version: map.version, nodes: map.nodes, cards: map.cards, originals: map.originals, undo: map.undo },
        });
      if (body.op !== "undo")
        map.history.push(JSON.stringify({ nodes: map.nodes, cards: map.cards, originals: map.originals }));
      if (body.op === "sort") {
        map.originals.push(String(body.text ?? ""));
        // The real map adds cards. Sorting the same words again would show each one twice.
        map.cards.push(...String(body.text ?? "")
          .split(/\n/)
          .map((text) => text.trim())
          .filter(Boolean)
          .map((text, i) => ({ id: `c${map.version}-${i}`, text, kind: "task", state: "waiting" })));
      }
      if (body.op === "add") {
        map.nodes.push({
          id: `n${map.nodes.length + 1}`,
          text: String(body.text ?? ""),
          parent: "",
          colour: "Indigo",
          x: 0,
          y: 0,
          folded: false,
        });
      }
      if (body.op === "decide") {
        const card = map.cards.find((c) => c.id === body.id);
        if (card) {
          card.state = "kept";
          const node: MapNode = {
            id: `n${map.nodes.length + 1}`,
            text: card.text,
            parent: "",
            colour: "Indigo",
            x: 0,
            y: 0,
            folded: false,
          };
          map.nodes.push(node);
          card.bubble = node.id;
        }
      }
      if (body.op === "link") {
        const node = map.nodes.find((n) => n.id === body.id);
        if (!node || node.link) return route.fulfill({ status: 409, json: { error: "conflict" } });
        map.created += 1;
        node.link = { kind: String(body.kind), id: `t${map.created}` };
        if (opts.dropLinkReply) {
          map.version += 1;
          map.undo = true;
          return route.abort();
        }
      }
      if (body.op === "undo") {
        const prev = map.history.pop();
        if (prev) Object.assign(map, JSON.parse(prev), { undo: map.history.length > 0, version: map.version + 1, created: map.created, history: map.history });
      } else {
        map.version += 1;
        map.undo = true;
      }
      return route.fulfill({
        json: { version: map.version, nodes: map.nodes, cards: map.cards, originals: map.originals, undo: map.undo },
      });
      } finally {
        release();
      }
    }
    return route.abort();
  });
  if (opts.holdSpeech)
    await page.addInitScript(() => {
      (window as unknown as { __holdSpeech?: boolean }).__holdSpeech = true;
    });
  await page.goto(`${origin}/`);
  await page.getByLabel("What’s on your mind?").waitFor();
  return { page, map };
}

let browser: Browser;
let offBundle = { js: "", css: "" };
let onBundle = { js: "", css: "" };
let almostBundle = { js: "", css: "" };

beforeAll(async () => {
  offBundle = await bundle({});
  almostBundle = await bundle({
    NEXT_PUBLIC_TEMPO_PART_MESSAGES: "true",
    NEXT_PUBLIC_TEMPO_PART_MAP: "true",
    NEXT_PUBLIC_TEMPO_PART_STYLE: "true",
  });
  onBundle = await bundle({
    NEXT_PUBLIC_TEMPO_PART_MESSAGES: "1",
    NEXT_PUBLIC_TEMPO_PART_MAP: "1",
    NEXT_PUBLIC_TEMPO_PART_STYLE: "1",
  });
  const executablePath = [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync);
  browser = await launchChrome({ executablePath, args: ["--no-sandbox"] });
}, 60000);

afterAll(async () => {
  await browser?.close();
});

async function hear(page: Page, words: string) {
  await page.evaluate((transcript) => {
    const mic = (window as unknown as { __mic?: { onresult?: (event: { results: { transcript: string }[][] }) => void } }).__mic;
    mic?.onresult?.({ results: [[{ transcript }]] });
  }, words);
}

async function type(page: Page, text: string) {
  const field = page.getByLabel("What’s on your mind?");
  await field.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text);
  await expect(await field.inputValue()).toBe(text);
}

describe("switches off", () => {
  test("Capture stays as before and loads no tool", async () => {
    const { page } = await openPage(browser, offBundle, 1280);
    await type(page, "Buy soap");
    expect(await page.getByRole("button", { name: "Open messages" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Mind map and tools" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Say it better" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Speak" }).count()).toBe(0);
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Buy soap");
    await page.close();
  }, 20000);
  test("only an exact 1 turns a part on", async () => {
    const { page } = await openPage(browser, almostBundle, 1280);
    expect(await page.getByRole("button", { name: "Open messages" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Mind map and tools" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Speak" }).count()).toBe(0);
    await page.close();
  }, 20000);
});

describe("tools on Capture", () => {
  test("Messages loads only when opened, lands in the draft, and waits for a tap", async () => {
    const { page } = await openPage(browser, onBundle, 1280, { messages: "ok" });
    await type(page, "Keep this");
    expect(await page.getByRole("button", { name: "Mail and Telegram" }).count()).toBe(0);
    await page.getByRole("button", { name: "Open messages" }).click();
    await page.getByRole("button", { name: "Mail and Telegram" }).click();
    await page.getByText("Buy oat milk").waitFor();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Keep this");
    await page.getByRole("button", { name: "Add to the box" }).click();
    const field = page.getByLabel("What’s on your mind?");
    expect(await field.inputValue()).toBe("Keep this\nBuy oat milk");
    await page.getByRole("button", { name: "Undo adding" }).click();
    expect(await field.inputValue()).toBe("Keep this");
    await page.getByRole("button", { name: "Add to the box" }).click();
    await field.click();
    await page.keyboard.type(" please");
    expect(await field.inputValue()).toContain("please");
    await page.getByRole("button", { name: "Close messages" }).click();
    expect(await page.getByRole("button", { name: "Open messages" }).evaluate((node) => node === document.activeElement)).toBe(true);
    await page.close();
  }, 20000);

  test("Messages failure leaves Capture usable", async () => {
    const { page } = await openPage(browser, onBundle, 1280, { messages: "fail" });
    await type(page, "Still here");
    await page.getByRole("button", { name: "Open messages" }).click();
    await page.getByRole("button", { name: "Mail and Telegram" }).click();
    await page.getByText("We couldn’t check your messages. Try again.").waitFor();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Still here");
    await page.getByRole("button", { name: "Close messages" }).click();
    await type(page, "Still here and more");
    await page.close();
  }, 20000);

  test("Map opens from the Capture words, keeps them, and undoes", async () => {
    const { page } = await openPage(browser, onBundle, 1280);
    await type(page, "Call the bank");
    await page.getByRole("button", { name: "Mind map and tools" }).click();
    await page.getByRole("button", { name: "Back to capture" }).waitFor();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Call the bank");
    await page.getByRole("button", { name: "Mind map", exact: true }).click();
    await page.getByLabel("New thought").fill("extra bubble words");
    await page.getByRole("button", { name: "Brain dump", exact: true }).click();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Call the bank");
    await page.getByRole("button", { name: "Mind map", exact: true }).click();
    await page.getByLabel("New thought").fill("Buy stamps");
    await page.getByRole("button", { name: "Add bubble" }).click();
    await page.locator("[data-bubble]").filter({ hasText: "Buy stamps" }).waitFor();
    await page.getByRole("button", { name: "Undo" }).click();
    await page.locator("[data-bubble]").filter({ hasText: "Buy stamps" }).waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Back to capture" }).click();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Call the bank");
    expect(await page.getByRole("button", { name: "Mind map and tools" }).evaluate((node) => node === document.activeElement)).toBe(true);
    await page.close();
  }, 20000);

  test("turning a bubble into a task happens once", async () => {
    const map = mapState();
    map.nodes = [{ id: "n1", text: "Water plants", parent: "", colour: "Indigo", x: 10, y: 10, folded: false }];
    const first = await openPage(browser, onBundle, 1280, { map });
    await type(first.page, "Water plants");
    await first.page.getByRole("button", { name: "Mind map and tools" }).click();
    await first.page.getByRole("button", { name: "Back to capture" }).waitFor();
    await first.page.getByRole("button", { name: "Mind map", exact: true }).click();
    await first.page.locator("[data-bubble='n1']").click();
    await first.page.getByText("Turn into a task, page or goal").click();
    await first.page.getByRole("button", { name: "Create task" }).dblclick();
    await first.page.getByText("Open task").waitFor();
    expect(map.created).toBe(1);
    const second = await openPage(browser, onBundle, 1280, { map });
    await second.page.getByRole("button", { name: "Mind map and tools" }).click();
    await second.page.getByRole("button", { name: "Back to capture" }).waitFor();
    await second.page.getByRole("button", { name: "Mind map", exact: true }).click();
    await second.page.locator("[data-bubble='n1']").click();
    expect(await second.page.getByRole("button", { name: "Create task" }).count()).toBe(0);
    expect(map.created).toBe(1);
    await first.page.close();
    await second.page.close();
  }, 20000);

  test("a lost map reply still makes one task", async () => {
    const map = mapState();
    map.nodes = [{ id: "n1", text: "Pay rent", parent: "", colour: "Indigo", x: 10, y: 10, folded: false }];
    const { page } = await openPage(browser, onBundle, 1280, { map, dropLinkReply: true });
    await type(page, "Pay rent");
    await page.getByRole("button", { name: "Mind map and tools" }).click();
    await page.getByRole("button", { name: "Back to capture" }).waitFor();
    await page.getByRole("button", { name: "Mind map", exact: true }).click();
    await page.locator("[data-bubble='n1']").click();
    await page.getByText("Turn into a task, page or goal").click();
    await page.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("alert").waitFor();
    expect(map.created).toBe(1);
    await page.close();
  }, 20000);

  test("Style compares, waits for approve, undoes, and refuses a changed draft", async () => {
    const { page } = await openPage(browser, onBundle, 1280);
    const field = page.getByLabel("What’s on your mind?");
    await type(page, "Buy very fresh milk");
    await field.evaluate((node: HTMLTextAreaElement) => {
      node.focus();
      node.setSelectionRange(0, node.value.length);
      node.dispatchEvent(new Event("select", { bubbles: true }));
    });
    await page.getByRole("button", { name: "Say it better" }).click();
    expect(await field.inputValue()).toBe("Buy very fresh milk");
    await page.getByRole("button", { name: "Shorter" }).click();
    await page.getByRole("button", { name: "Use it" }).waitFor();
    expect(await field.inputValue()).toBe("Buy very fresh milk");
    await page.getByRole("button", { name: "Use it" }).click();
    expect(await field.inputValue()).toBe("Buy fresh milk");
    await page.getByRole("button", { name: "Undo wording" }).click();
    expect(await field.inputValue()).toBe("Buy very fresh milk");
    await field.evaluate((node: HTMLTextAreaElement) => {
      node.focus();
      node.setSelectionRange(0, node.value.length);
      node.dispatchEvent(new Event("select", { bubbles: true }));
    });
    await page.getByRole("button", { name: "Say it better" }).click();
    await page.getByRole("button", { name: "Shorter" }).click();
    await page.getByRole("button", { name: "Use it" }).waitFor();
    await field.evaluate((node: HTMLTextAreaElement) => {
      node.value = "Buy very fresh milk today";
      node.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.getByRole("button", { name: "Use it" }).click();
    await page.getByText("The original changed or this field cannot fit the result. Select again.").waitFor();
    expect(await field.inputValue()).toBe("Buy very fresh milk today");
    await page.close();
  }, 20000);

  test("spoken words go to the draft once while a tool is open or closed", async () => {
    const { page } = await openPage(browser, onBundle, 1280, { messages: "ok" });
    await type(page, "Typed");
    await page.getByRole("button", { name: "Speak" }).click();
    await see.poll(async () => page.getByLabel("What’s on your mind?").inputValue()).toBe("Typed\nspoken tea");
    await page.getByRole("button", { name: "Open messages" }).click();
    await page.getByRole("button", { name: "Speak" }).click();
    await see.poll(async () => page.getByLabel("What’s on your mind?").inputValue()).toBe("Typed\nspoken tea\nspoken tea");
    await page.close();
  }, 20000);

  test("help comes before the tools and stays word for word", async () => {
    const { page } = await openPage(browser, onBundle, 1280);
    await type(page, "I want to kill myself");
    await page.getByRole("heading", { name: "Help is available" }).waitFor();
    await page.getByText("Your text stays here. It was not sent to the AI.").waitFor();
    expect(await page.getByRole("button", { name: "Open messages" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Mind map and tools" }).count()).toBe(0);
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("I want to kill myself");
    await page.close();
  }, 20000);

  test("typed words during listening stay", async () => {
    const { page } = await openPage(browser, onBundle, 1280, { holdSpeech: true });
    await type(page, "Buy soap");
    await page.getByRole("button", { name: "Speak" }).click();
    await page.getByRole("button", { name: "Stop listening" }).waitFor();
    const field = page.getByLabel("What’s on your mind?");
    await field.click();
    await page.keyboard.type(" now");
    await hear(page, "spoken tea");
    await see.poll(async () => field.inputValue()).toBe("Buy soap now\nspoken tea");
    await page.close();
  }, 20000);

  test("a crisis sentence typed during listening keeps its words and the help panel", async () => {
    const { page } = await openPage(browser, onBundle, 1280, { holdSpeech: true });
    await page.getByRole("button", { name: "Speak" }).click();
    await page.getByRole("button", { name: "Stop listening" }).waitFor();
    await type(page, "I want to kill myself");
    await page.getByRole("heading", { name: "Help is available" }).waitFor();
    expect(await page.getByRole("button", { name: "Stop listening" }).count()).toBe(1);
    await hear(page, "spoken tea");
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toContain("I want to kill myself");
    await page.getByRole("heading", { name: "Help is available" }).waitFor();
    await page.close();
  }, 20000);

  test("a message added during listening stays", async () => {
    const { page } = await openPage(browser, onBundle, 1280, { messages: "ok", holdSpeech: true });
    await type(page, "Keep this");
    await page.getByRole("button", { name: "Speak" }).click();
    await page.getByRole("button", { name: "Stop listening" }).waitFor();
    await page.getByRole("button", { name: "Open messages" }).click();
    await page.getByRole("button", { name: "Mail and Telegram" }).click();
    await page.getByText("Buy oat milk").waitFor();
    await page.getByRole("button", { name: "Add to the box" }).click();
    await hear(page, "spoken tea");
    const field = page.getByLabel("What’s on your mind?");
    await see.poll(async () => field.inputValue()).toContain("spoken tea");
    const value = await field.inputValue();
    expect(value).toContain("Keep this");
    expect(value).toContain("Buy oat milk");
    await page.close();
  }, 20000);

  test("a whole crisis sentence typed in the open map is kept and help shows", async () => {
    const { page } = await openPage(browser, onBundle, 1280);
    await type(page, "Call the bank");
    await page.getByRole("button", { name: "Mind map and tools" }).click();
    await page.getByRole("button", { name: "Back to capture" }).waitFor();
    const field = page.getByLabel("What’s on your mind?");
    await field.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("I want to kill myself");
    await page.getByRole("heading", { name: "Help is available" }).waitFor();
    expect(await page.getByRole("button", { name: "Back to capture" }).count()).toBe(1);
    await page.getByRole("button", { name: "Back to capture" }).click();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("I want to kill myself");
    await page.getByRole("heading", { name: "Help is available" }).waitFor();
    await page.close();
  }, 20000);

  test("after Sort and Back the draft is unchanged and a second Sort makes nothing new", async () => {
    const map = mapState();
    const { page } = await openPage(browser, onBundle, 1280, { map });
    await type(page, "Call the bank");
    await page.getByRole("button", { name: "Mind map and tools" }).click();
    await page.getByRole("button", { name: "Back to capture" }).waitFor();
    await page.getByRole("button", { name: "Sort it for me" }).click();
    await page.getByText("1 of 1").waitFor();
    await page.getByRole("button", { name: "Back to capture" }).click();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Call the bank");
    const cards = map.cards.length;
    const originals = map.originals.length;
    await page.getByRole("button", { name: "Mind map and tools" }).click();
    await page.getByRole("button", { name: "Back to capture" }).waitFor();
    const sort = page.getByRole("button", { name: "Sort it for me" });
    await see(sort).toBeDisabled();
    expect(map.cards.length).toBe(cards);
    expect(map.originals.length).toBe(originals);
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Call the bank");
    await page.close();
  }, 20000);

  test("a blocked map file leaves Capture usable", async () => {
    const { page } = await openPage(browser, onBundle, 1280, { blockMap: true });
    await type(page, "Still here");
    await page.getByRole("button", { name: "Mind map and tools" }).click();
    await page.getByText("The map could not open. You can still write here.").waitFor();
    expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe("Still here");
    await type(page, "Still here and more");
    await page.close();
  }, 20000);

  test("keyboard names, 44px targets, 390 width, reduced motion", async () => {
    const { page } = await openPage(browser, onBundle, 390);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await type(page, "A short line");
    const open = page.getByRole("button", { name: "Open messages" });
    await open.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Close messages" }).waitFor();
    expect(await page.getByRole("button", { name: "Close messages" }).getAttribute("data-size")).toBe("touch");
    expect(await page.getByRole("button", { name: "Speak" }).getAttribute("data-size")).toBe("touch");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.close();
    const wide = await openPage(browser, onBundle, 1280);
    await type(wide.page, "A short line");
    const wideOverflow = await wide.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wideOverflow).toBeLessThanOrEqual(1);
    await wide.page.close();
  }, 20000);
});
