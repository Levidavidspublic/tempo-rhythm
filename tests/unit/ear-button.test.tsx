import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { serveFixture } from "../../apps/web/components/look/serve";
import { packs, voiceFile } from "../../apps/web/lib/ear/packs";

const fixture = join(import.meta.dir, "../../apps/web/components/look/frame.fixture.tsx");
type Served = Awaited<ReturnType<typeof serveFixture>>;
let browser: Browser, on: Served, off: Served, older: Served, bench: Served;
beforeAll(async () => {
  const { chromium } = await import("@playwright/test");
  [browser, on, off, older, bench] = await Promise.all([
    chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }),
    serveFixture(fixture, ["NEWLOOK", "DICTATION", "MAP"]),
    serveFixture(fixture, ["NEWLOOK", "MAP"]),
    serveFixture(fixture, ["DICTATION"]),
    serveFixture(join(fixture, "../bench.fixture.tsx"), ["NEWLOOK", "DICTATION"]),
  ]);
}, 60_000);
afterAll(async () => {
  await browser?.close();
  for (const served of [on, off, older, bench]) served?.stop();
});

// The worker of these tests hears what the test says. The real one is tried by scripts/ear-sound.ts.
const hearing = `
  const say = new BroadcastChannel("test-ear");
  let last = "", pieces = 0;
  say.onmessage = ({ data }) => { if (data.type === "ask") return say.postMessage({ type: "state", pieces }); if (data.type === "last") last = data.words; else if (data.to) postMessage(data.to); };
  onmessage = ({ data }) => {
    if (data.type === "load") postMessage({ type: "ready" });
    if (data.type === "start") say.postMessage({ type: "started", lang: data.lang });
    if (data.type === "sound") pieces++;
    if (data.type === "finish") { if (last) postMessage({ type: "final", words: last }); postMessage({ type: "done" }); }
  };`;
const address = (file: { file: string; sha256: string }) => "/ear/" + file.file + "?" + file.sha256.slice(0, 12);

type Options = { served?: Served; width?: number; height?: number; packs?: boolean; dark?: boolean; lang?: "en" | "he" };
async function at<T>(path: string, check: (page: Page, asked: string[], context: BrowserContext) => Promise<T>, options: Options = {}) {
  const { served = on, width = 1280, height = width < 700 ? 844 : 900, lang = "en" } = options;
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", colorScheme: options.dark ? "dark" : "light" });
  try {
    const asked: string[] = [];
    await context.route("**/ear/**", (route) => {
      asked.push(new URL(route.request().url()).pathname);
      return route.request().url().includes("worker.js") ? route.fulfill({ contentType: "text/javascript", body: hearing }) : route.fallback();
    });
    await context.addInitScript(() => {
      const open: MediaStreamTrack[] = [];
      Object.assign(window, { openTracks: () => open.filter((track) => track.readyState === "live").length });
      const real = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices);
      if (real) navigator.mediaDevices.getUserMedia = async (wish) => { const stream = await real(wish); open.push(...stream.getTracks()); return stream; };
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(served.url);
    await page.evaluate(async ([files, language]) => {
      localStorage.setItem("tempo:ear:lang", language);
      const kept = await caches.open("tempo-ear-1");
      for (const file of files) await kept.put(file, new Response("pack"));
    }, [options.packs === false ? [] : [...Object.values(packs), voiceFile].map(address), lang] as const);
    if (path) await open(page, path);
    const result = await check(page, asked, context);
    expect(errors).toEqual([]);
    return result;
  } finally {
    await context.close();
  }
}
async function open(page: Page, path: string) {
  await page.waitForFunction(() => window.reviewFixture);
  await page.evaluate((to) => window.reviewFixture.open(to), path);
  await page.locator("#flow-content > fieldset:not([disabled])").waitFor({ state: "attached" });
}
const mic = (page: Page) => page.locator(".ear-button:visible").first();
const tracks = (page: Page) => page.evaluate(() => (window as unknown as { openTracks(): number }).openTracks());
const say = (page: Page, type: "soFar" | "final", words: string) => page.evaluate((to) => {
  const channel = new BroadcastChannel("test-ear");
  channel.postMessage({ to });
  channel.close();
}, { type, words });
async function speak(page: Page) {
  const started = page.evaluate(() => new Promise<string>((done) => {
    const channel = new BroadcastChannel("test-ear");
    channel.onmessage = ({ data }) => { if (data.type === "started") { channel.close(); done(data.lang); } };
  }));
  await mic(page).click();
  await page.getByText("Listening. Speak now.").waitFor();
  return started;
}
const closed = (page: Page) => page.waitForFunction(() => (window as unknown as { openTracks(): number }).openTracks() === 0);

test("with the part off nothing shows and nothing loads, and the older way stays", () => at("/brain-dump", async (page, asked) => {
  await page.getByLabel("What’s on your mind?").fill("Buy milk");
  expect(await page.locator(".ear-button, .ear-field, [data-ear-line]").count()).toBe(0);
  await open(page, "/tasks");
  expect(await page.locator(".ear-button, .ear-field, [data-ear-line]").count()).toBe(0);
  expect(asked).toEqual([]);
}, { served: off }));

test("nothing is downloaded before a tap, and the tap says what comes", () => at("/tasks", async (page, asked) => {
  expect(asked).toEqual([]);
  await mic(page).click();
  const offer = page.getByRole("group", { name: "Speak instead of typing" });
  expect(await offer.textContent()).toContain("The sound never leaves it and is not kept.");
  await offer.getByRole("button", { name: "Download 36 MB" }).waitFor();
  await offer.getByRole("radio", { name: "עברית" }).click();
  await offer.getByRole("button", { name: "Download 42 MB" }).waitFor();
  expect(asked).toEqual([]);
  expect(await tracks(page)).toBe(0);
  await offer.getByRole("button", { name: "Not now" }).click();
  expect(await offer.count()).toBe(0);
}, { packs: false }));

test("a wrong or broken download is never kept", () => at("/tasks", async (page, _asked, context) => {
  await context.route("**/*.pack?*", (route) => route.fulfill({ contentType: "text/html", body: "<p>Sign in</p>" }));
  await mic(page).click();
  await page.getByRole("button", { name: /^Download/ }).click();
  await page.getByText("The download did not finish.").waitFor();
  expect(await page.evaluate(async () => (await (await caches.open("tempo-ear-1")).keys()).length)).toBe(0);
}, { packs: false }));

test("a site built without the files says so, and typing goes on", () => at("/tasks", async (page, _asked, context) => {
  await context.route("**/*.pack?*", (route) => route.fulfill({ status: 404, body: "" }));
  await mic(page).click();
  await page.getByRole("button", { name: /^Download/ }).click();
  await page.getByText("Speaking isn’t ready on this site yet. Its files are missing here. Typing always works.").waitFor();
  const field = page.getByLabel("Quick add", { exact: true });
  await field.fill("Typed");
  expect(await field.inputValue()).toBe("Typed");
  expect(await tracks(page)).toBe(0);
}, { packs: false }));

test("words stand in the field while somebody speaks, a correction stays, and nothing is sent", () => at("/tasks", async (page) => {
  const field = page.getByLabel("Quick add", { exact: true });
  await field.fill("Today:");
  const before = await page.locator("[data-task]").count();
  expect(await speak(page)).toBe("en");
  await say(page, "soFar", " Call no one");
  await expectValue(field, "Today: Call no one");
  await say(page, "soFar", " Call the dentist on Thursday at");
  await expectValue(field, "Today: Call the dentist on Thursday at");
  // The person changes a word with the keyboard. It is not overwritten by what was heard before.
  await field.press("Home");
  await page.keyboard.type("! ");
  await say(page, "final", " Call the dentist on Thursday at quarter past four.");
  expect(await field.inputValue()).toContain("! ");
  expect(await field.inputValue()).toContain("quarter past four.");
  await mic(page).click();
  await page.getByText("Check the words. You can change them.").waitFor();
  expect(await page.locator(".ear-times b").allTextContents()).toEqual(["Thursday 16:15"]);
  expect(await page.locator("[data-task]").count()).toBe(before);
  expect(await tracks(page)).toBe(0);
}));

test("the last words still come after Stop, but never into a field that was sent", () => at("/tasks", async (page) => {
  const field = page.getByLabel("Quick add", { exact: true });
  await speak(page);
  await say(page, "soFar", " Water the");
  await expectValue(field, "Water the");
  await page.evaluate(() => { const channel = new BroadcastChannel("test-ear"); channel.postMessage({ type: "last", words: " Water the plants." }); channel.close(); });
  await mic(page).click();
  await expectValue(field, "Water the plants.");
  await speak(page);
  await say(page, "soFar", " And the basil");
  await expectValue(field, "Water the plants. And the basil");
  await page.getByRole("button", { name: "Add task" }).click();
  await closed(page);
  await say(page, "soFar", " And the basil again");
  await page.waitForTimeout(200);
  expect(await field.inputValue()).not.toContain("again");
}));

for (const path of ["/journal", "/brain-dump"]) test("words come and stay, also the last ones: " + path, () => at(path, async (page) => {
  const field = page.locator(".ear-field textarea").first();
  await speak(page);
  await say(page, "soFar", " Call the dentist");
  await expectValue(field, "Call the dentist");
  await page.evaluate(() => { const channel = new BroadcastChannel("test-ear"); channel.postMessage({ type: "last", words: " Call the dentist on Thursday at quarter past four." }); channel.close(); });
  await mic(page).click();
  await expectValue(field, "Call the dentist on Thursday at quarter past four.");
}));

const ends: [string, (page: Page, context: BrowserContext) => Promise<unknown>][] = [
  ["Escape", (page) => page.keyboard.press("Escape")],
  ["leaving the page", (page) => page.evaluate(() => window.reviewFixture.open("/calendar"))],
  ["signing out", (page) => page.evaluate(() => document.dispatchEvent(new Event("tempo:person-changed")))],
  ["a hidden window", (page) => page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  })],
  ["another tab that listens", async (_page, context) => {
    const other = await context.newPage();
    await other.goto(on.url);
    await open(other, "/tasks");
    await mic(other).click();
  }],
  ["reading aloud", (page) => page.evaluate(() => document.dispatchEvent(new Event("tempo:reading")))],
  ["the voice of the browser", (page) => page.evaluate(() => Object.defineProperty(speechSynthesis, "speaking", { value: true, configurable: true }))],
];
for (const [name, end] of ends) test("the microphone closes at once: " + name, () => at("/tasks", async (page, _asked, context) => {
  await speak(page);
  await say(page, "soFar", " Water the plants");
  await expectValue(page.getByLabel("Quick add", { exact: true }), "Water the plants");
  expect(await tracks(page)).toBe(1);
  await end(page, context);
  await closed(page);
  if (name !== "leaving the page") expect(await page.getByLabel("Quick add", { exact: true }).inputValue()).toBe("Water the plants");
}));

for (const [lang, words] of [["en", " I want to kill myself"], ["he", " אני רוצה למות"]] as const)
  for (const [width, height] of [[1280, 900], [390, 844], [390, 480]])
    test(`spoken words of danger bring the numbers at once: ${lang} ${width}x${height}`, () => at("/brain-dump", async (page) => {
      await speak(page);
      await say(page, "soFar", words);
      for (const number of ["101", "1201"]) {
        await page.waitForFunction((to) => [...document.querySelectorAll<HTMLElement>(`a[href="tel:${to}"]`)].some((link) => {
          const box = link.getBoundingClientRect();
          return box.height >= 44 && box.top >= 0 && box.bottom <= innerHeight &&
            link.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }), number);
      }
      await closed(page);
      expect(await page.getByLabel("What’s on your mind?").inputValue()).toBe(words.trim());
      // The same words, typed, show the same help.
      const spoken = await page.locator("[data-writing-help]").count();
      await page.reload();
      await open(page, "/brain-dump");
      await page.getByLabel("What’s on your mind?").fill("");
      await page.getByLabel("What’s on your mind?").pressSequentially(words.trim());
      expect(await page.locator("[data-writing-help]").count()).toBe(spoken);
    }, { width, height, lang }));

const refusals: [string, string][] = [
  ["NotAllowedError", "The microphone is off for Tempo."],
  ["NotFoundError", "I can’t find a microphone."],
  ["NotReadableError", "Another app is using the microphone."],
];
for (const [name, words] of refusals) test("one kind sentence and typing works: " + name, () => at("/tasks", async (page) => {
  await page.evaluate((error) => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", error)); }, name);
  await mic(page).click();
  await page.getByText(words).waitFor();
  const field = page.getByLabel("Quick add", { exact: true });
  await field.fill("Typed");
  expect(await field.inputValue()).toBe("Typed");
}));

for (const width of [1280, 390]) test("the shared message box has it, on paper and as one line of glass: " + width, () => at("", async (page) => {
  for (const form of await page.locator("form.look-message:not([aria-busy=true])").all()) {
    expect(await form.locator(".ear-button").count()).toBe(1);
    await form.locator("textarea").fill("");
    await form.scrollIntoViewIfNeeded();
    await form.locator(".ear-button").click();
    await form.getByText("Listening. Speak now.").waitFor();
    await say(page, "soFar", " Free at three");
    await expectValue(form.locator("textarea"), "Free at three");
    const inside = await form.evaluate((box) => {
      const outer = box.getBoundingClientRect();
      return Array.from(box.querySelectorAll("textarea, .ear-line, .ear-button, [type=submit]"), (part) => {
        const own = part.getBoundingClientRect();
        return own.left >= outer.left && own.right <= outer.right && own.top >= outer.top && own.bottom <= outer.bottom;
      });
    });
    expect(inside).toEqual([true, true, true, true]);
    await page.keyboard.press("Escape");
    await closed(page);
    expect(await page.locator("[data-said]").textContent()).not.toContain("sent");
  }
}, { width, served: bench }));

for (const [width, height, size] of [[390, 844, 100], [390, 664, 100], [390, 844, 200], [1280, 800, 100]])
  test(`Help and Send of the Coach stay in reach beside the card: ${width}x${height} ${size} %`, () => at("/coach", async (page) => {
    await page.evaluate((to) => { document.documentElement.style.fontSize = to + "%"; }, size);
    await mic(page).click();
    await page.getByRole("group", { name: "Speak instead of typing" }).waitFor();
    const reach = await page.locator("form[data-component=Composer] button:visible").evaluateAll((all) => all
      .filter((button): button is HTMLButtonElement => /^(?:Help|Send|Speak)/.test(button.getAttribute("aria-label") ?? button.textContent ?? ""))
      .map((button) => {
        const box = button.getBoundingClientRect();
        return [0.1, 0.5, 0.9].every((down) => button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height * down)));
      }));
    expect(reach.length).toBeGreaterThanOrEqual(3);
    expect(reach).not.toContain(false);
  }, { width, height, packs: false }));

for (const width of [390, 1280]) test(`the line of the microphone takes no room from the words, and goes with them, Coach ${width}`, () => at("/coach", async (page) => {
  const field = page.locator("form[data-component=Composer] textarea:visible");
  const free = (await field.boundingBox())!.width;
  await mic(page).click();
  await page.getByText("Listening. Speak now.").waitFor();
  expect((await field.boundingBox())!.width).toBeGreaterThan(free * 0.9);
  const line = (await page.locator(".ear-line").boundingBox())!;
  const box = (await field.boundingBox())!;
  expect(line.y >= box.y + box.height - 1 || line.y + line.height <= box.y + 1).toBe(true);
  await page.evaluate(() => new BroadcastChannel("test-ear").postMessage({ type: "last", words: "Call the dentist on Thursday at quarter past four." }));
  await page.waitForTimeout(100);
  await page.getByRole("button", { name: "Stop listening" }).click();
  await page.locator(".ear-times").waitFor();
  // Practice has nobody to send to, so Send is closed here. The press itself is in the walk.
  await page.locator("form[data-component=Composer]").evaluate((form) => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await page.locator(".ear-line").waitFor({ state: "detached" });
}, { width }));

test("the button is the same in every place", async () => {
  for (const path of ["/tasks", "/brain-dump", "/coach", "/journal"]) await at(path, async (page) => {
    expect(await page.locator(".ear-button:visible").count()).toBe(1);
    expect(await mic(page).getAttribute("aria-label")).toBe("Speak instead of typing");
  });
});

for (const served of ["new", "older"] as const) for (const width of [1280, 390]) for (const dark of [false, true])
  test(`touch, contrast and room: ${served} ${width} ${dark ? "night" : "day"}`, () => at("/tasks", async (page) => {
    if (dark) await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; document.querySelector<HTMLElement>(".tf")!.dataset.zenTheme = "dark"; });
    const look = () => page.evaluate(() => {
      const box = document.querySelector(".ear-button")!.getBoundingClientRect();
      return { box: [box.width, box.height], wide: document.documentElement.scrollWidth - innerWidth };
    });
    expect(await look()).toEqual({ box: [48, 48], wide: 0 });
    await mic(page).click();
    await page.getByRole("group", { name: "Speak instead of typing" }).waitFor();
    for (const part of [".ear-offer p", ".ear-offer small", ".ear-offer .look-lit", ".ear-offer .look-quiet", ".ear-offer [role=radio]"])
      for (const contrast of await contrasts(page, part)) expect(contrast).toBeGreaterThanOrEqual(4.5);
    // What can be pressed, also where a part draws itself smaller than its press area.
    for (const press of await page.locator(".ear-offer button").all()) expect(await press.evaluate((button) => {
      button.scrollIntoView({ block: "center" });
      const { left, width, top, height } = button.getBoundingClientRect();
      return [-23, 0, 23].every((down) => button.contains(document.elementFromPoint(left + width / 2, top + height / 2 + down)));
    })).toBe(true);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect((await look()).wide).toBe(0);
  }, { width, dark, packs: false, served: served === "new" ? on : older }));

test("Settings deletes what was downloaded", () => at("/settings/preferences", async (page) => {
  await page.getByText("42 MB on this device").waitFor();
  await page.getByRole("button", { name: "Delete עברית" }).click();
  await page.getByText("Deleted.").waitFor();
  expect(await page.getByText("36 MB on this device").count()).toBe(1);
  await page.getByRole("button", { name: "Delete English" }).click();
  await page.getByText("Nothing is downloaded.").waitFor();
  expect(await page.evaluate(() => caches.has("tempo-ear-1"))).toBe(false);
}));

async function expectValue(field: ReturnType<Page["locator"]>, value: string) {
  const { expect: see } = await import("@playwright/test");
  await see(field).toHaveValue(value);
}
/** Of each matching element against the first ground behind it. */
function contrasts(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((all) => all.map((element) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (colors: string[]) => {
      canvas.clearRect(0, 0, 1, 1);
      for (const color of colors) { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); }
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const light = (rgb: number[]) => {
      const [r, g, b] = rgb.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const grounds: string[] = [];
    for (let at: Element | null = element; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      const picture = style.backgroundImage.match(/(?:rgba?|oklch|oklab|color)\([^()]*\)/g);
      // Of a gradient the middle colour stands for the whole.
      if (picture && at === element) grounds.unshift(picture[Math.floor(picture.length / 2)]);
      else if (style.backgroundColor !== "rgba(0, 0, 0, 0)") grounds.unshift(style.backgroundColor);
    }
    const ground = light(paint(grounds));
    const ink = light(paint([...grounds, getComputedStyle(element).color]));
    return (Math.max(ground, ink) + 0.05) / (Math.min(ground, ink) + 0.05);
  }));
}
