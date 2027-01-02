import { serve, spawnSync } from "bun";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Script } from "node:vm";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { audible } from "./Controls";
import { Sea } from "./Sea";
import { Orb } from "./Orb";
import { Rail } from "../Zen";
import { DestinationList } from "../shell/Directory";

test("the initial print shows all four wave layers before hydration", () => {
  const page = renderToStaticMarkup(<Sea still />);
  expect(page.match(/class="print-wave"/g)).toHaveLength(4);
  expect(page).toContain('data-still="true"');
  expect(page).toContain('class="fuji"');
  expect(page).toContain('class="boat"');
  expect(page).toContain('class="grain"');
});
test("focus keeps its elapsed text accessible while paused", () => {
  const page = renderToStaticMarkup(<Orb paused elapsed={61000}>1:01</Orb>);
  expect(page).toContain('role="timer"');
  expect(page).toContain('data-paused="true"');
  expect(page).toContain("1:01");
});
test("sound waits for settings and honors quiet intervals, time zone and pause", () => {
  const at = Date.UTC(2026, 11, 29, 21, 0);
  const prefs = { timezone: "Asia/Jerusalem", quietFrom: "23:00", quietTo: "07:00", pausedUntil:null };
  expect(audible(null,false,at)).toBe(false);
  expect(audible(prefs,false,at)).toBe(false);
  expect(audible(prefs,false,at+8*3600000)).toBe(true);
  expect(audible({...prefs,quietFrom:"22:00",quietTo:"23:30"},false,at)).toBe(false);
  expect(audible({...prefs,quietFrom:"12:00",quietTo:"14:00",pausedUntil:at+60000},false,at)).toBe(false);
});

import { skyAt } from "./Sky";
test("the clock moves east to west regardless of theme, then hands off to the moon", () => {
  const hour = (h: number) => skyAt(new Date(2026, 11, 29, h));
  expect(hour(8).daylight).toBe(true);
  expect(hour(8).x).toBeLessThan(hour(12).x);
  expect(hour(12).y).toBeLessThan(hour(16).y);
  expect(hour(12).x).toBeCloseTo(50);
  expect(hour(0).daylight).toBe(false);
  expect(hour(20).x).toBeLessThan(hour(4).x);
  expect(hour(0).phase).not.toBe(hour(20).phase);
});

test("Coach portraits let the Flow browser fixture load as a classic script", () => {
  const bundle = spawnSync([
    process.execPath, "build", import.meta.dir + "/../review.fixture.tsx",
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}',
    "--loader", ".css:text",
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  expect(() => new Script(bundle.stdout.toString())).not.toThrow();
});

test("schedule drag handles stay on their ticks from the first frame", async () => {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<html data-look="glass" style="--water-arrive:700ms;--water-spring:linear">
      <style>* { animation-play-state: paused !important }</style>
      <div class="tf" data-screen="today"><section class="today-day"><button data-move-id="1">Morning</button></section></div>
      <div class="tf" data-screen="calendar"><div id="flow-content"><button data-move-id="2">Lunch</button></div></div>
    </html>`);
    await page.addStyleTag({ path: import.meta.dir + "/glass.css" });
    const positions = () => page.locator("[data-move-id]").evaluateAll(items =>
      items.map(item => item.getBoundingClientRect().toJSON()));
    const initial = await positions();
    await page.evaluate(() => document.getAnimations().forEach(animation => { animation.finish(); }));
    expect(await positions()).toEqual(initial);
  } finally {
    await browser.close();
  }
});

test("relative media URLs resolve beside the Next stylesheet on nested routes", async () => {
  const { portrait, companions } = await import("./portraits");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => route.request().url().endsWith(".css")
      ? route.fulfill({ contentType: "text/css", body: ":root { --portrait-Liora: url(../media/Liora.hash.webp) }" })
      : route.fulfill({ contentType: "text/html", body: '<link rel="stylesheet" href="/_next/static/chunks/glass.css">' }));
    await page.goto("http://localhost/app/coach");
    await page.addScriptTag({ content: `const companions = ${JSON.stringify(companions)}` });
    const src = await page.evaluate(portrait, "Liora");
    expect(new URL(src, page.url()).pathname).toBe("/_next/static/media/Liora.hash.webp");
  } finally {
    await browser.close();
  }
});

async function timed<T>(name: string, operation: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Phone fixture timed out at ${name}`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

type PhoneStep = <T>(name: string, operation: PromiseLike<T>, limit?: number) => Promise<T>;

let cachedTailwind: Promise<string> | undefined;
function tailwindCss(web: string) {
  cachedTailwind ??= (async () => {
    const load = createRequire(join(web, "package.json"));
    const from = join(web, "app/globals.css");
    const result = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(readFileSync(from, "utf8"), { from });
    return result.css;
  })();
  return cachedTailwind;
}

/** The real workspace with its real styles, open on a phone. `parts` are the switches that are on. */
async function openPhone<T>(
  measure: (page: import("@playwright/test").Page, step: PhoneStep) => Promise<T>,
  ...parts: string[]
) {
  // Leave time for cleanup before Bun's 60s timeout, even after several slow steps.
  const deadline = performance.now() + 53_000;
  const remaining = (limit: number) => Math.max(1, Math.min(limit, Math.floor(deadline - performance.now())));
  const step: PhoneStep = (name, operation, limit = 20_000) => timed(name, operation, remaining(limit));
  const env = Object.fromEntries([["NODE_ENV", "production"], ...parts.map(part => ["NEXT_PUBLIC_TEMPO_PART_" + part, "1"])]);
  const web = join(import.meta.dir, "../../..");
  const out = mkdtempSync(join(tmpdir(), "large-text-"));
  let browser: Awaited<ReturnType<typeof import("@playwright/test")["chromium"]["launch"]>> | undefined;
  let server: ReturnType<typeof serve> | undefined;
  let failed = false;
  try {
    // The real workspace with its real styles, in the order the pages load them.
    const built = spawnSync([
      process.execPath, "build", join(import.meta.dir, "../review.fixture.tsx"),
      "--target", "browser", "--define", "process.env=" + JSON.stringify(env),
      ...Object.entries(env).flatMap(([name, value]) => ["--define", `process.env.${name}=${JSON.stringify(value)}`]),
      "--loader", ".svg:file", "--outdir", out,
    ], { timeout: remaining(40_000), killSignal: "SIGKILL" });
    if (!built.success) throw Error(`Phone fixture build failed (${built.signalCode ?? built.exitCode}): ${built.stderr}`);
    const read = (file: string) => readFileSync(file, "utf8");
    const inline = (file: string): string => read(file).replace(/@import "(\.[^"]+)";/g,
      (_, path) => inline(join(dirname(file), path)));
    const css = [await step("Tailwind CSS", tailwindCss(web)), read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")),
      read(join(out, "review.fixture.css")), inline(join(import.meta.dir, "glass.css"))].join("\n");
    // Serve the megabytes of script. Through the browser's control pipe they can stall.
    const files: Record<string, [body: string, type: string]> = {
      "/": ['<!doctype html><html data-look="glass"><link rel="stylesheet" href="/look.css"><body><script type="module" src="/app.js"></script></body></html>', "text/html"],
      "/look.css": [css + "* { transition: none !important; animation: none !important }", "text/css"],
      "/app.js": [read(join(out, "review.fixture.js")), "text/javascript"],
    };
    server = serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
      const [body, type] = files[new URL(request.url).pathname] ?? [];
      return body ? new Response(body, { headers: { "Content-Type": type + "; charset=utf-8" } }) : new Response(null, { status: 404 });
    } });
    const { chromium } = await step("load Playwright", import("@playwright/test"));
    browser = await step("launch Chromium", chromium.launch({ timeout: remaining(20_000) }), 21_000);
    const page = await step("new page", browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }));
    await step("load page", page.goto(server.url.href), 31_000);
    await step("fixture ready", page.waitForFunction(() => window.reviewFixture), 31_000);
    return await measure(page, step);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      if (browser) {
        const closing = timed("close browser", browser.close(), 5_000);
        // Preserve the original step name if the browser stopped responding.
        if (failed) await closing.catch(() => undefined);
        else await closing;
      }
    } finally {
      server?.stop(true);
      rmSync(out, { recursive: true, force: true });
    }
  }
}
/** The bar and the calendar at both text sizes and in both directions. Measured once for the two tests below. */
function measurePhones() {
  return openPhone(async (page, step) => {
    await step("open Calendar", page.evaluate(() => window.reviewFixture.open("/calendar")));
    await step("Calendar ready", page.locator(".cal[aria-busy=false] .cal-tools .primary").waitFor(), 31_000);
    const all = [];
    for (const width of [320, 360, 390, 430]) for (const text of [100, 200]) for (const dir of ["ltr", "rtl"]) {
      await step("resize Calendar", page.setViewportSize({ width, height: 844 }));
      const seen = await step(`measure Calendar ${width}/${text}/${dir}`, page.evaluate(({ text, dir }) => {
        document.documentElement.style.fontSize = text + "%";
        document.querySelector(".tf")!.setAttribute("dir", dir);
        const inked = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const { left, right } = range.getBoundingClientRect();
          return { left, right };
        };
        const words = [...document.querySelectorAll(".dock button")].filter(el => el.textContent)
          .map(inked).sort((a, b) => a.left - b.left);
        const add = document.querySelector(".cal-tools .primary")!;
        const button = add.getBoundingClientRect(), ink = inked(add);
        // The date gets what New leaves over. From 390 on it never breaks inside a word.
        const date = document.createRange();
        date.selectNodeContents(document.querySelector(".cal-heading")!.firstChild!);
        const lines = new Set(Array.from(date.getClientRects(), rect => rect.top)).size;
        return {
          date: innerWidth < 390 || lines <= date.toString().trim().split(/\s+/).length,
          words: words.length,
          gap: Math.min(...words.slice(1).map((word, i) => word.left - words[i].right)),
          font: Number.parseFloat(getComputedStyle(document.querySelector(".dock button")!).fontSize),
          fits: ink.left >= button.left && ink.right <= button.right && button.left >= 0 && button.right <= innerWidth,
          sideways: document.documentElement.scrollWidth > innerWidth,
        };
      }, { text, dir }));
      all.push({ label: [width, text, dir].join("/"), ...seen });
    }
    return all;
  });
}
let measured: ReturnType<typeof measurePhones> | undefined;
function phones() {
  measured ??= measurePhones();
  return measured;
}

test("the phone bar's words stay apart at double text size", async () => {
  for (const seen of await phones()) {
    expect(seen.words, seen.label).toBe(4);
    expect(seen.gap, seen.label).toBeGreaterThanOrEqual(3);
    expect(seen.font, seen.label).toBeGreaterThanOrEqual(16);
  }
}, 60000);

test("Calendar's New stays whole inside a phone at double text size", async () => {
  for (const seen of await phones()) {
    expect(seen.fits, seen.label).toBe(true);
    expect(seen.date, seen.label).toBe(true);
    expect(seen.sideways, seen.label).toBe(false);
  }
}, 60000);

test("parts keep a readable surface, whole day columns and plain disabled words", async () => {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(`<html data-look="glass" data-theme="light"><body style="--tp-ground:Canvas"><p id="ground" style="background:Canvas"></p>
      <style>.offline { background: none } [data-slot=calendar] div { display: flex } [data-slot=calendar] button { flex: none; box-sizing: border-box } .wk button:disabled { opacity: .55 }</style>
      <main class="plain-sheet">Connect an agent</main><main class="offline" data-offline-shell="">Offline</main>
      <div class="tf" data-tempo-flow data-zen-theme="light">
        <header class="topbar"><button id="bar">W</button><div data-feedback><dialog open><button id="tell">Something is off</button></dialog></div></header>
        <div class="content">
          <div data-slot="calendar"><div>${'<button data-variant="ghost">28</button>'.repeat(7)}</div></div>
          <div class="wk"><button id="make" disabled>Make and save</button></div>
        </div>
      </div>
    </body></html>`);
    await page.addStyleTag({ path: import.meta.dir + "/glass.css" });
    const seen = await page.evaluate(() => {
      const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
      return {
        lone: style(".plain-sheet").backgroundColor === style("#ground").backgroundColor,
        offline: style(".offline").backgroundColor === style("#ground").backgroundColor,
        month: [...document.querySelectorAll("[data-slot=calendar] button")].reduce((sum, day) => sum + day.getBoundingClientRect().width, 0),
        faded: style("#make").opacity,
        bar: style("#bar").borderRadius,
        tell: style("#tell").paddingInlineStart,
      };
    });
    expect(seen).toMatchObject({ lone: true, offline: true, faded: "1", bar: "50%", tell: "12px" });
    expect(seen.month).toBeLessThan(300);
  } finally {
    await browser.close();
  }
});

test("a simple mode still shows three rows and no top bar on a phone", async () => {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const shown = async (screen: string, focus: string, alert = "") => {
      await page.setContent(`<html data-look="glass"><body><div class="tf" data-tempo-flow data-zen-theme="light" data-screen="${screen}">
        <header class="topbar">Bar</header><main><div class="mode-bar" data-mode="simple" data-focus="${focus}">Simple</div>
        <div class="content" id="flow-content"><div class="page-head">Head</div><nav class="segmented">Views</nav>${alert}
        <section>${'<div class="row" data-task>Task</div>'.repeat(5)}</section></div></main></div></body></html>`);
      await page.addStyleTag({ path: import.meta.dir + "/../../parts/modes/modes.css" });
      await page.addStyleTag({ path: import.meta.dir + "/glass.css" });
      return page.evaluate(() => Object.fromEntries([".topbar", ".page-head", ".segmented", ".row"].map(selector =>
        [selector, [...document.querySelectorAll(selector)].filter(el => el.checkVisibility()).length])));
    };
    expect(await shown("tasks", "list")).toEqual({ ".topbar": 1, ".page-head": 1, ".segmented": 0, ".row": 3 });
    expect(await shown("today", "step")).toMatchObject({ ".topbar": 0, ".page-head": 0 });
    // Nothing is put away while help stands on the page.
    expect(await shown("tasks", "list", '<section role="alert">101</section>')).toMatchObject({ ".segmented": 1, ".row": 5 });
  } finally {
    await browser.close();
  }
});

test("the Coach keeps Send and Help above the edge under the bars of the parts", async () => {
  const seen = await openPhone(async (page, step) => {
    const all = [];
    for (const mode of ["Standard", "Advanced", "Simple"]) {
      await step("open Settings", page.evaluate(() => window.reviewFixture.open("/settings")));
      const choice = page.locator("#flow-content .mode-switch");
      await step("mode switch", choice.waitFor(), 31_000);
      await step(`select ${mode}`, choice.getByRole("button", { name: mode, exact: true }).click(), 31_000);
      await step(`wait for ${mode}`, page.locator(`.mode-bar[data-mode="${mode.toLowerCase()}"]`).waitFor({ state: "attached" }), 31_000);
      await step("open Coach", page.evaluate(() => window.reviewFixture.open("/coach")));
      await step("Send button", page.getByRole("button", { name: "Send", exact: true }).waitFor(), 31_000);
      all.push({ mode, ...await step(`measure Coach ${mode}`, page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const edge = Math.min(box("#flow-content").bottom, innerHeight) + 1;
        return {
          send: box("[aria-label=Send]").bottom <= edge,
          help: box(".coach-row [aria-label='Help is available']").bottom <= edge,
          messages: box(".coach-scroll").height >= 100,
        };
      })) });
    }
    return all;
  }, "MODES", "WELCOME");
  expect(seen).toEqual(["Standard", "Advanced", "Simple"].map(mode => ({ mode, send: true, help: true, messages: true })));
}, 60000);

test("help numbers that come and go with the focus start no animation again", async () => {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "no-preference" });
    await page.setContent(`<html data-look="glass" style="--water-arrive:200ms;--water-spring:linear"><style>@keyframes float { from { translate: 0 60px } }
      [data-state=open] { animation: float 200ms; position: fixed; top: 200px }</style>
      <div class="tf" data-tempo-flow data-screen="tasks"><div id="flow-content"><input aria-label="Task"><button>Add</button></div>
      <div role="dialog" data-slot="dialog-content" data-state="open"><button>Save</button></div></div></html>`);
    await page.addStyleTag({ path: import.meta.dir + "/glass.css" });
    await page.waitForTimeout(500);
    const seen = await page.evaluate(async () => {
      const places = () => [...document.querySelectorAll("button")].map(button => button.getBoundingClientRect().top);
      const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const still = places();
      const started: string[] = [];
      document.addEventListener("animationstart", event => started.push((event as AnimationEvent).animationName));
      const numbers = document.createElement("a");
      numbers.href = "tel:101";
      document.body.append(numbers);
      await frame();
      const withHelp = places();
      // What comes up now stands at once, without its entrance.
      const late = document.querySelector("[role=dialog]")!.cloneNode(true) as HTMLElement;
      document.querySelector(".tf")!.append(late);
      const place = late.getBoundingClientRect().top;
      await frame();
      const entrance = place - late.getBoundingClientRect().top;
      late.replaceWith();
      started.length = 0;
      numbers.replaceWith();
      const gone = places();
      await frame();
      return { moved: [withHelp, gone, places()].some(now => now.some((top, i) => top !== still[i])), started, entrance };
    });
    expect(seen).toEqual({ moved: false, started: [], entrance: 0 });
  } finally {
    await browser.close();
  }
});

test("a window keeps its place when the help numbers go while the page still comes in", async () => {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "no-preference" });
    for (const [screen, host] of [["chat", '<div id="flow-content">'], ["today", '<div><div class="today-main">']]) {
      await page.setContent("<p></p>");
      await page.setContent(`<html data-look="glass" style="--water-arrive:20s;--water-spring:linear"><div class="tf" data-tempo-flow data-screen="${screen}" style="padding-inline-start:220px">${host}
        <div role="dialog" data-slot="dialog-content" style="position:fixed;left:50%;top:50%"><button>Chat</button></div></div></div><a href="tel:101">101</a></html>`);
      await page.addStyleTag({ path: import.meta.dir + "/glass.css" });
      const [pressed, released] = await page.evaluate(async () => {
        const place = () => { const { x, y } = document.querySelector("button")!.getBoundingClientRect(); return [x, y].join(); };
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const before = place();
        document.querySelector("a")!.replaceWith();
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        return [before, place()];
      });
      expect(released, screen).toBe(pressed);
    }
  } finally {
    await browser.close();
  }
});

test("a look in the address is only shown, never kept", async () => {
  const bundle = spawnSync([process.execPath, "-e", `
    const built = await Bun.build({ entrypoints: ["look-entry.tsx"], target: "browser", define: { "process.env.NODE_ENV": '"production"' },
      plugins: [{ name: "entry", setup(builder) {
        builder.onResolve({ filter: /look-entry/ }, () => ({ path: "${import.meta.dir}/look-entry.tsx", namespace: "look" }));
        builder.onLoad({ filter: /.*/, namespace: "look" }, () => ({ loader: "tsx", resolveDir: "${import.meta.dir}",
          contents: 'import { createRoot } from "react-dom/client"; import { Look } from "${import.meta.dir}/Look"; createRoot(document.querySelector("main")!).render(<Look />);' }));
      } }] });
    if (!built.success) throw Error(built.logs.join("\\n"));
    await Bun.write(Bun.stdout, built.outputs[0]);
  `], { cwd: import.meta.dir });
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<html><main></main></html>" }));
    const visit = async (path: string) => {
      await page.goto("http://localhost" + path);
      await page.addScriptTag({ content: bundle.stdout.toString(), type: "module" });
      await page.waitForFunction(() => document.documentElement.dataset.look);
      return page.evaluate(() => [document.documentElement.dataset.look, localStorage.getItem("tempo.look")]);
    };
    expect(await visit("/?look=paper")).toEqual(["paper", null]);
    expect(await visit("/")).toEqual(["glass", null]);
    // Back to the address shows it again, and still keeps nothing.
    await page.evaluate(() => { history.pushState(null, "", "/?look=paper"); history.pushState(null, "", "/today"); history.back(); });
    await page.waitForFunction(() => document.documentElement.dataset.look === "paper");
    expect(await page.evaluate(() => localStorage.getItem("tempo.look"))).toBeNull();
    // What a person has chosen stays as it is.
    await page.evaluate(() => localStorage.setItem("tempo.look", "paper"));
    expect(await visit("/?look=glass")).toEqual(["glass", "paper"]);
    expect(await visit("/")).toEqual(["paper", "paper"]);
  } finally {
    await browser.close();
  }
}, 30000);

test("the phone topbar keeps the whole logo and 44px buttons reachable at 320, 360 and 390", async () => {
  const seen = await openPhone(async page => {
    await page.evaluate(() => window.reviewFixture.open("/today"));
    await page.locator(".topbar .brand .seal").waitFor();
    // Include the feedback launcher so the narrow topbar is tested at full button count.
    await page.evaluate(() => {
      const bar = document.querySelector(".topbar")!;
      if (!bar.querySelector("[data-feedback]")) {
        const wrap = document.createElement("div");
        wrap.setAttribute("data-feedback", "");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "feedback-launch";
        btn.setAttribute("aria-label", "Something is off");
        btn.textContent = "!";
        wrap.append(btn);
        bar.append(wrap);
      }
    });
    const results = [];
    for (const width of [320, 360, 390]) for (const dir of ["ltr", "rtl"]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(dir => document.querySelector(".tf")!.setAttribute("dir", dir), dir);
      const data = await page.evaluate(() => {
        const vw = window.innerWidth;
        const bar = document.querySelector(".topbar")!.getBoundingClientRect();
        const brand = document.querySelector(".topbar .brand")!.getBoundingClientRect();
        const seal = document.querySelector(".topbar .brand .seal")!.getBoundingClientRect();
        const buttons = [...document.querySelectorAll<HTMLElement>(".topbar button")]
          .filter(button => button.checkVisibility())
          .map(button => {
            const r = button.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return {
              w: Math.round(r.width),
              h: Math.round(r.height),
              inside: r.left >= 0 && r.right <= vw && r.top >= 0,
              hit: !!hit && button.contains(hit),
              top: Math.round(r.top),
            };
          });
        return {
          vw,
          overflow: document.documentElement.scrollWidth > vw,
          sealWhole: seal.width >= 24 && seal.height >= 24 && seal.left >= brand.left && seal.right <= brand.right && seal.left >= 0 && seal.right <= vw,
          brandEdge: document.querySelector(".tf")!.getAttribute("dir") === "rtl" ? vw - brand.right <= 8 : brand.left <= 8,
          barHeight: Math.round(bar.height),
          minSize: Math.min(...buttons.map(b => Math.min(b.w, b.h))),
          allInside: buttons.every(b => b.inside && b.hit),
          oneRow: new Set(buttons.map(b => b.top)).size === 1,
        };
      });
      // Without the new look Sign out stands in the bar on a phone too, and Profile opens the page, as on the base.
      const out = page.locator(".topbar > button.exit");
      const outVisible = await out.isVisible() && await out.evaluate((button) => {
        const r = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
      const noMenu = await page.locator(".topbar button.avatar").getAttribute("aria-haspopup") === null;
      results.push({ label: `${width}/${dir}`, ...data, outVisible, noMenu });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => document.querySelector(".tf")!.setAttribute("dir", "ltr"));
    const desktopExitVisible = await page.locator(".topbar > button.exit").isVisible().catch(() => false);
    return { results, desktopExitVisible };
  }, "FEEDBACK", "MODES", "LOOKS");
  for (const row of seen.results) {
    expect(row.overflow, row.label).toBe(false);
    expect(row.sealWhole, row.label).toBe(true);
    expect(row.brandEdge, row.label).toBe(true);
    expect(row.minSize, row.label).toBeGreaterThanOrEqual(44);
    expect(row.allInside, row.label).toBe(true);
    // Seven buttons and the seal are wider than 320. There the bar has two rows, 100 high on the base and not higher here.
    if (row.vw === 320) expect(row.barHeight, row.label).toBeLessThanOrEqual(100);
    else expect(row.oneRow, row.label).toBe(true);
    expect(row.outVisible, row.label).toBe(true);
    expect(row.noMenu, row.label).toBe(true);
  }
  expect(seen.desktopExitVisible).toBe(true);
}, 60000);

test("number badges stay on one line, show 99+ from 100 and keep the full count for screen readers", async () => {
  const web = join(import.meta.dir, "../../..");
  const read = (file: string) => readFileSync(file, "utf8");
  const inline = (file: string): string => read(file).replace(/@import "(\.[^"]+)";/g,
    (_, path) => inline(join(dirname(file), path)));
  const css = [
    await tailwindCss(web),
    read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")),
    read(join(import.meta.dir, "../flow.css")),
    inline(join(import.meta.dir, "glass.css")),
  ].join("\n");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    for (const count of [9, 13, 99, 100]) {
      const railHtml = renderToStaticMarkup(
        <Rail screen="today" go={() => {}} counts={{ needsYou: count, notifications: count }} />
      );
      const dirHtml = renderToStaticMarkup(
        <DestinationList
          choose={() => {}}
          list={["notifications", "needsYou", "today"]}
          counts={{ needsYou: count, notifications: count }}
          current="today"
        />
      );
      await page.setContent(`<!doctype html><html data-look="glass" data-theme="light"><body>
        <div class="tf" data-tempo-flow data-zen-theme="light" dir="ltr">
          ${railHtml}
          <main><div class="content" id="flow-content">${dirHtml}</div></main>
        </div>
      </body></html>`);
      await page.addStyleTag({ content: css });
      for (const [theme, dir] of [["light", "ltr"], ["dark", "rtl"]] as const) {
        await page.evaluate(({ theme, dir }) => {
          document.documentElement.setAttribute("data-theme", theme);
          const tf = document.querySelector(".tf")!;
          tf.setAttribute("data-zen-theme", theme);
          tf.setAttribute("dir", dir);
        }, { theme, dir });
        const expectedVisible = count >= 100 ? "99+" : String(count);
        const check = await page.evaluate(() => {
          const inspect = (selector: string) => {
            const btn = document.querySelector<HTMLElement>(selector)!;
            const badge = btn.querySelector<HTMLElement>(".menu-count")!;
            const visibleNode = badge.querySelector<HTMLElement>('[aria-hidden="true"]') ?? badge;
            const range = document.createRange();
            range.selectNodeContents(visibleNode);
            const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
            const lines = new Set(rects.map(r => Math.round(r.top))).size;
            const sr = badge.querySelector(".sr-only")?.textContent?.trim() ?? badge.textContent?.trim();
            const btnRect = btn.getBoundingClientRect();
            const badgeRect = badge.getBoundingClientRect();
            return {
              visibleText: visibleNode.textContent?.trim(),
              srText: sr,
              ariaDescription: btn.getAttribute("aria-description"),
              lines,
              inside: badgeRect.left >= btnRect.left - 1 && badgeRect.right <= btnRect.right + 1,
            };
          };
          return {
            railNeeds: inspect('.rail button[aria-label="Needs your yes"]'),
            railInbox: inspect('.rail button[aria-label="Inbox"]'),
            dirNeeds: inspect('.palette-list button[aria-label="Needs your yes"]'),
            dirInbox: inspect('.palette-list button[aria-label="Inbox"]'),
          };
        });
        for (const [label, item] of Object.entries(check)) {
          expect(item.visibleText, `${count}/${theme}/${dir}/${label} text`).toBe(expectedVisible);
          expect(item.srText, `${count}/${theme}/${dir}/${label} sr`).toBe(String(count));
          expect(item.ariaDescription, `${count}/${theme}/${dir}/${label} desc`).toBe(`${count} waiting`);
          expect(item.lines, `${count}/${theme}/${dir}/${label} lines`).toBe(1);
          expect(item.inside, `${count}/${theme}/${dir}/${label} inside`).toBe(true);
        }
      }
    }
  } finally {
    await browser.close();
  }
}, 60000);

test("without the new look the band of the views stands on every page, as on the base", async () => {
  const seen = await openPhone(async page => {
    await page.evaluate(() => window.reviewFixture.open("/today"));
    await page.locator(".mode-bar .mode-switch").waitFor();
    const today390 = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>(".mode-bar")!;
      const pill = document.querySelector<HTMLElement>(".mode-bar .mode-switch")!;
      const pillButton = pill.querySelector<HTMLElement>("button")!;
      const barBg = getComputedStyle(bar).backgroundColor;
      const barBorder = parseFloat(getComputedStyle(bar).borderBottomWidth);
      const pillRect = pill.getBoundingClientRect();
      const pillStyle = getComputedStyle(pill);
      const btnStyle = getComputedStyle(pillButton);
      return {
        barTransparent: barBg === "rgba(0, 0, 0, 0)" || barBg === "transparent",
        barNoBorder: barBorder === 0,
        pillCompact: pillRect.width < window.innerWidth - 24,
        hasGlassClass: pill.classList.contains("water-glass"),
        motionStopped: pillStyle.animationName === "none" &&
          (btnStyle.transitionProperty === "none" || Number.parseFloat(btnStyle.transitionDuration) <= 0.001),
      };
    });
    // Settings at 390: the band is there too, and the choice also stands in Settings.
    await page.evaluate(() => window.reviewFixture.open("/settings"));
    await page.locator(".tf[data-screen=settings] .content > fieldset[aria-busy=false]").waitFor();
    const onSettings = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>(".mode-bar");
      const barSwitch = document.querySelector(".mode-bar .mode-switch");
      const settingsSwitch = document.querySelector("#flow-content .mode-switch");
      return {
        bandThere: !!barSwitch && !!bar?.checkVisibility() && bar.getBoundingClientRect().height >= 44,
        settingsChoicePresent: !!settingsSwitch && settingsSwitch.checkVisibility(),
      };
    });
    // Switch mode in Settings and verify it takes effect and stays when returning to Today.
    let switchedInSettings = false;
    const settingsAdvanced = page.locator("#flow-content .mode-switch").getByRole("button", { name: "Advanced", exact: true });
    if (await settingsAdvanced.isVisible().catch(() => false)) {
      await settingsAdvanced.click();
      await page.locator('.mode-bar[data-mode="advanced"]').waitFor({ state: "attached" });
      await page.evaluate(() => window.reviewFixture.open("/today"));
      await page.locator('.mode-bar[data-mode="advanced"] .mode-switch button[aria-pressed="true"]').waitFor();
      switchedInSettings = (await page.locator('.mode-bar .mode-switch button[aria-pressed="true"]').textContent()) === "Advanced";
    }
    // And on Tasks and Pages, with all three views to press.
    await page.evaluate(() => window.reviewFixture.open("/tasks"));
    await page.locator(".tf[data-screen=tasks] .content > fieldset[aria-busy=false]").waitFor();
    const bandOnTasks = await page.locator(".mode-bar .mode-switch button:visible").count();
    await page.locator(".mode-bar .mode-switch").getByRole("button", { name: "Standard", exact: true }).click();
    await page.locator('.mode-bar[data-mode="standard"]').waitFor();
    // "Hard day?" belongs to Today only.
    const hardDay = await page.locator(".mode-suggest").count();
    await page.evaluate(() => window.reviewFixture.open("/notes"));
    await page.locator(".tf[data-screen=notes] .content > fieldset[aria-busy=false]").waitFor();
    const bandOnPages = await page.locator(".mode-bar .mode-switch button:visible").count();
    return { today390, onSettings, switchedInSettings, bandOnTasks, bandOnPages, hardDay };
  }, "MODES", "LOOKS");
  expect(seen.today390).toEqual({
    barTransparent: false,
    barNoBorder: false,
    pillCompact: true,
    hasGlassClass: false,
    motionStopped: true,
  });
  expect(seen.onSettings).toEqual({ bandThere: true, settingsChoicePresent: true });
  expect(seen.switchedInSettings).toBe(true);
  expect([seen.bandOnTasks, seen.bandOnPages, seen.hardDay]).toEqual([3, 3, 0]);
}, 60000);
