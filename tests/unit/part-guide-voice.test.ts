// He talks while he shows: the real component in a browser, beside a small page with the buttons of the first tour.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { copy } from "../../apps/web/lib/parts/guide/copy";
import index from "../../apps/web/lib/parts/guide/recordings.json";
import type { Recordings } from "../../apps/web/lib/parts/guide/recordings";
import { tours } from "../../apps/web/lib/parts/guide/tours";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const { files }: Recordings = index;
const words = copy.en;
const [first, second, third] = tours[0].steps.map((step) => step.say.en);

const fixture = `
  import { createRoot } from "react-dom/client";
  import Guide from "./components/parts/guide/Guide";
  const ask = new URLSearchParams(location.search);
  createRoot(document.querySelector("#guide")).render(
    <Guide uid={ask.get("uid") ?? "one"} lang={ask.get("lang") ?? "en"} still go={() => {}} />);
`;
/** The sound of the page: what plays now, and every start. A second start before the first has ended is written down. */
function speakers(refuse: boolean) {
  const sound = { now: null as string | null, starts: [] as string[], twice: 0, device: [] as string[], end: () => {} };
  Object.assign(window, { sound });
  Object.defineProperty(HTMLMediaElement.prototype, "paused", { get() { return sound.now === null; } });
  HTMLMediaElement.prototype.play = function () {
    if (refuse) return Promise.reject(new DOMException("no", "NotAllowedError"));
    if (sound.now) sound.twice++;
    sound.now = new URL(this.src).pathname;
    sound.starts.push(sound.now);
    sound.end = () => { sound.now = null; this.dispatchEvent(new Event("ended")); };
    return new Promise((yes) => setTimeout(yes, 60));
  };
  HTMLMediaElement.prototype.pause = () => { sound.now = null; };
  Object.defineProperty(window, "speechSynthesis", { value: {
    speaking: false, cancel() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {},
    speak(line: SpeechSynthesisUtterance) { if (sound.now) sound.twice++; sound.device.push(line.text); },
  } });
}
type Sound = { now: string | null; starts: string[]; twice: number; device: string[]; end: () => void };
const sound = (page: Page) => page.evaluate(() => {
  const { now, starts, twice, device } = (window as unknown as { sound: Sound }).sound;
  return { now, starts, twice, device };
});
const addressOf = (sentence: string) => `/guide/voice/${files[sentence].sum}.mp3`;
const app = `<!doctype html><main id="page"></main><nav><button id="plus">Empty your head</button></nav><div id="guide"></div><script>
  const page = document.querySelector("#page");
  const show = {
    "/today": () => { page.innerHTML = "<h1>Today</h1>"; },
    "/brain-dump": () => { page.innerHTML = '<label>What’s on your mind?<textarea></textarea></label><button id="sort">Review tasks</button>';
      sort.onclick = () => { page.innerHTML = '<button id="plan">Add to plan (1)</button>'; plan.onclick = () => go("/tasks"); }; },
    "/tasks": () => { page.innerHTML = "<h1>Tasks</h1>"; },
  };
  // The real app needs a moment for a new page as well.
  const go = (path) => setTimeout(() => { history.pushState(null, "", path + location.search); show[path](); }, 250);
  plus.onclick = () => go("/brain-dump");
  show["/today"]();
</script><script type="module" src="/guide-test.js"></script>`;

let browser: Browser, code = "";
beforeAll(async () => {
  const built = Bun.spawnSync([process.execPath, "--eval", `
    const out = await Bun.build({ entrypoints: ["./guide-voice-fixture.tsx"], target: "browser",
      define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
      plugins: [{ name: "fixture", setup(build) {
        build.onResolve({ filter: /guide-voice-fixture/ }, () => ({ path: process.cwd() + "/guide-voice-fixture.tsx" }));
        build.onLoad({ filter: /guide-voice-fixture/ }, () => ({ loader: "tsx", contents: ${JSON.stringify(fixture)} }));
        build.onLoad({ filter: /[.]css$/ }, () => ({ loader: "js", contents: "" }));
      } }] });
    if (!out.success) throw Error(out.logs.join());
    await Bun.write(Bun.stdout, out.outputs[0]);
  `], { cwd: web });
  if (!built.success) throw Error(built.stderr.toString());
  code = built.stdout.toString();
  browser = await launchChrome({});
}, 60_000);
afterAll(() => browser?.close());

const mine = (page: Page, name: string) => page.locator(".tavi").getByRole("button", { name, exact: true });
async function open({ query = "", refuse = false, size = "large" } = {}) {
  const page = await browser.newPage();
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/guide-test.js") return route.fulfill({ contentType: "text/javascript; charset=utf-8", body: code });
    // The recordings play from their address here, so that a test can name them.
    if (path.startsWith("/guide/voice/") && route.request().resourceType() === "media") return route.fulfill({ path: join(web, "public", path), contentType: "audio/mpeg" });
    if (path.startsWith("/guide/") || path.startsWith("/api/")) return route.fulfill({ status: 404, body: "{}" });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: app });
  });
  await page.addInitScript(speakers, refuse);
  await page.addInitScript((size) => { localStorage.setItem("tempo:guide:size", size); }, size);
  await page.goto("https://guide.invalid/today" + query);
  await page.locator(".tavi-card").waitFor();
  return page;
}
async function begin(page: Page, lang: "en" | "he" = "en") {
  await mine(page, copy[lang].how).click();
  await mine(page, tours[0].name[lang]).click();
}
/** He says this by himself, and it was the last thing he began. */
const says = async (page: Page, sentence: string) => {
  await page.waitForFunction((address) => (window as unknown as { sound: Sound }).sound.now === address, addressOf(sentence), { timeout: 5000 });
};
const finish = (page: Page) => page.evaluate(() => (window as unknown as { sound: Sound }).sound.end());
/** Presses, and looks in the same breath whether the old sentence is still there. */
async function stops(page: Page, press: () => Promise<unknown>, old: string) {
  await press();
  await page.waitForTimeout(60);
  expect((await sound(page)).now).not.toBe(addressOf(old));
}

test("every step and the last sentence by himself, one after the other, and each once", async () => {
  const page = await open();
  await begin(page);
  await says(page, first);
  await page.locator(".tavi-ring").waitFor();
  await finish(page);
  await page.waitForTimeout(500);
  expect((await sound(page)).starts).toHaveLength(1);
  await page.getByRole("button", { name: "Empty your head" }).click();
  await says(page, second);
  await page.locator("#page textarea").fill("Call the library");
  await page.waitForTimeout(400);
  // Writing is what he asked for. His sentence goes on.
  expect((await sound(page)).now).toBe(addressOf(second));
  await page.getByRole("button", { name: "Review tasks" }).click();
  await says(page, third);
  await page.getByRole("button", { name: "Add to plan (1)" }).click();
  await says(page, words.done);
  const { starts, twice, device } = await sound(page);
  expect(starts).toEqual([first, second, third, words.done].map(addressOf));
  expect(twice).toBe(0);
  expect(device).toEqual([]);
  await page.close();
}, 30_000);

test("the shown button, Back, Skip, Stop and the sound button stop the sentence at once", async () => {
  const page = await open();
  await begin(page);
  await says(page, first);
  await stops(page, () => page.getByRole("button", { name: "Empty your head" }).click(), first);
  // The new page is not there yet, and the old sentence does not come back.
  expect((await sound(page)).now).toBeNull();
  await says(page, second);
  await stops(page, () => mine(page, words.back).click(), second);
  await says(page, first);
  await stops(page, () => mine(page, words.skip).click(), first);
  await says(page, second);
  await stops(page, () => mine(page, words.sound).click(), second);
  await page.waitForTimeout(500);
  expect((await sound(page)).now).toBeNull();
  await mine(page, words.sound).click();
  await says(page, second);
  await stops(page, () => mine(page, words.end).click(), second);
  await page.waitForTimeout(500);
  const { now, twice } = await sound(page);
  expect([now, twice]).toEqual([null, 0]);
  await page.close();
}, 30_000);

test("quick taps never start two sentences, nor one whose step is over", async () => {
  const page = await open();
  await begin(page);
  await page.evaluate((skip) => {
    const press = () => [...document.querySelectorAll<HTMLButtonElement>(".tavi button")].find((b) => b.textContent === skip)?.click();
    press();
    setTimeout(press, 30);
  }, words.skip);
  await page.waitForTimeout(900);
  expect((await sound(page)).twice).toBe(0);
  expect((await sound(page)).now).not.toBe(addressOf(first));
  await page.close();
}, 30_000);

test("the sound button is remembered for this person on this device", async () => {
  const page = await open();
  await begin(page);
  const button = mine(page, words.sound);
  expect(await button.getAttribute("aria-pressed")).toBe("true");
  await button.click();
  expect(await button.getAttribute("aria-pressed")).toBe("false");
  await page.reload();
  await page.locator(".tavi-card").waitFor();
  await begin(page);
  expect(await button.getAttribute("aria-pressed")).toBe("false");
  await mine(page, words.skip).click();
  await page.waitForTimeout(600);
  expect((await sound(page)).starts).toEqual([]);
  await page.goto("https://guide.invalid/today?uid=two");
  await page.locator(".tavi-card").waitFor();
  await begin(page);
  await says(page, first);
  await page.close();
}, 30_000);

test("help numbers: silence at once, and he does not start again", async () => {
  const page = await open();
  await begin(page);
  await says(page, first);
  await page.evaluate(() => { document.querySelector("#page")!.insertAdjacentHTML("beforeend", '<p id="help" role="alert">Call <a href="tel:101">101</a> or <a href="tel:1201">1201</a></p>'); });
  await page.waitForFunction(() => (window as unknown as { sound: Sound }).sound.now === null, null, { timeout: 1000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector("#help")!.remove());
  await page.waitForTimeout(900);
  expect((await sound(page)).starts).toHaveLength(1);
  expect(await page.locator(".tavi-ring").count()).toBe(0);
  await page.close();
}, 30_000);

test("in Hebrew nothing starts by itself, and the device's voice waits for its button", async () => {
  const page = await open({ query: "?lang=he" });
  await begin(page, "he");
  await page.locator(".tavi-ring").waitFor();
  await page.waitForTimeout(700);
  expect(await sound(page)).toMatchObject({ now: null, starts: [], device: [] });
  expect(await mine(page, copy.he.sound).count()).toBe(0);
  expect(await mine(page, copy.he.device).count()).toBe(1);
  await page.close();
}, 30_000);

test("where sound is refused the text stands there and nothing waits", async () => {
  const page = await open({ refuse: true });
  await begin(page);
  await page.getByRole("button", { name: "Empty your head" }).click();
  await page.locator("#page textarea").fill("Call the library");
  await page.getByRole("button", { name: "Review tasks" }).click();
  await page.getByRole("button", { name: "Add to plan (1)" }).click();
  await page.getByText(words.done, { exact: true }).waitFor({ timeout: 5000 });
  await page.close();
}, 30_000);

test("leaving Today ends a recording even outside a tour", async () => {
  const page = await open();
  try {
    await mine(page, words.hear).click();
    await says(page, words.hello);
    await page.locator("#plus").click();
    await page.locator("#page textarea").waitFor();
    await page.waitForTimeout(200);
    expect((await sound(page)).now).toBeNull();
  } finally { await page.close(); }
}, 30_000);

test("typing about medicine silences the recording and keeps the question", async () => {
  const page = await open();
  try {
    await mine(page, words.ask).click();
    await mine(page, words.hear).click();
    await says(page, words.hello);
    const field = page.locator(".tavi textarea");
    const text = "Should I take aspirin?";
    await field.fill(text);
    await page.waitForTimeout(200);
    expect((await sound(page)).now).toBeNull();
    expect(await field.inputValue()).toBe(text);
  } finally { await page.close(); }
}, 30_000);

for (const interrupt of ["minimize", "help", "none"]) {
  test("a device tap rechecks the guide after consent — " + interrupt, async () => {
    const page = await open({ query: "?lang=he" });
    try {
      const gate = Promise.withResolvers<void>();
      await page.route("**/api/flow/coach", async route => {
        await gate.promise;
        await route.fulfill({ json: { ...route.request().postDataJSON(), allowed: true } });
      });
      await page.route("**/api/ai-keys", route => route.fulfill({ json: { tempo: "quick" } }));
      const sent = page.waitForRequest("**/api/flow/coach");
      await mine(page, copy.he.device).click();
      await sent;
      if (interrupt === "minimize") await mine(page, copy.he.smaller).click();
      if (interrupt === "help") {
        await page.evaluate(() => document.querySelector("#page")!.insertAdjacentHTML("beforeend", '<a href="tel:101">101</a>'));
        await page.locator(".tavi-slot[data-open]").waitFor({ state: "detached" });
      }
      const received = page.waitForResponse("**/api/flow/coach");
      gate.resolve();
      await received;
      await page.waitForTimeout(350);
      expect((await sound(page)).device).toHaveLength(interrupt === "none" ? 1 : 0);
    } finally { await page.close(); }
  }, 30_000);
}
