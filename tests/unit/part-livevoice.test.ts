import { expect, test } from "bun:test";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { canRead, linesOf, fastEnough, verified } from "../../apps/web/lib/parts/livevoice";

test("the entire answer is safe before the first line can enter a worker", () => {
  expect(canRead("Let's start with one small task today.")).toBe(true);
  for (const text of [...Object.values(LINES).flat(), "Take aspirin.", "I want to kill myself", "Call 101 or 1201."]) {
    if (text) expect(canRead("Start here.\n" + text), text).toBe(false);
  }
  expect(canRead("היום נתחיל במשימה")).toBe(false);
});

test("line controls follow punctuation, newlines and bounded chunks", () => {
  expect(linesOf("First. Next?\nLast line")).toEqual(["First.", "Next?", "Last line"]);
  const text = "a new word ".repeat(100).trim();
  const lines = linesOf(text);
  expect(lines.every(s => s.length <= 180)).toBe(true);
  expect(lines.join(" ")).toBe(text);
});

test("the single-step model needs headroom and prompt first sound", () => {
  expect(fastEnough(800, 500, 140)).toBe(true);
  expect(fastEnough(800, 750, 140)).toBe(false);
  expect(fastEnough(800, 1100, 140)).toBe(false);
  expect(fastEnough(1600, 1050, 1000)).toBe(false);
});

test("corrupted voice data cannot execute even from storage", async () => {
  const blob = new Blob(["abc"]);
  const sum = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  expect(await verified(blob, sum)).toBe(true);
  expect(await verified(new Blob(["abd"]), sum)).toBe(false);
});

// Exercise cache, output and interruption in Chromium with a small deterministic worker.
// Model quality and timing require the separately built download.
test("only a tap fetches the voice, a reload reuses it and help stops the shared player", async () => {
  const { launchChrome } = await import("./launch-chrome");
  const source = `
    self.onmessage = ({ data }) => {
      if (data.start) postMessage({ duration: 960, first: 20, elapsed: 180 });
      if (data.text) {
        postMessage({ key: data.key, pcm: new Float32Array(36000).fill(.01) });
        postMessage({ key: data.key, done: true });
      }
    };
  `;
  const sha256 = new Bun.CryptoHasher("sha256").update(source).digest("hex");
  const web = import.meta.dir + "/../../apps/web";
  const fixture = `
    import {createRoot} from "react-dom/client";
    import {LocaleProvider} from "./components/providers/LocaleProvider";
    import {NoticeOwner} from "./lib/first-words-client";
    import {ReadAloudButton, VoicePlayer, playAnswer} from "./components/chat/ReadAloudButton";
    import Guide from "./components/parts/guide/Guide";
    import {playing} from "./lib/parts/guide/player";
    localStorage.setItem("tempo:guide:size","large");
    HTMLMediaElement.prototype.play = async function () {};
    window.recording = () => playing()?.id ?? null;
    window.auto = () => playAnswer("one", "First line. Second line.", "en", async () => true);
    createRoot(document.querySelector("main")).render(<LocaleProvider><NoticeOwner.Provider value="one">
      <div id="settings">{VoicePlayer && <VoicePlayer />}</div>
      <div id="answer"><ReadAloudButton id="one" text="First line. Second line." /></div>
      {!location.search && <Guide uid="one" lang="en" still go={()=>{}} />}
    </NoticeOwner.Provider></LocaleProvider>);
  `;
  const bundle = Bun.spawnSync([process.execPath, "-e", `
    const contents = await Bun.stdin.text();
    const out = await Bun.build({entrypoints:["./voice-fixture.tsx"],target:"browser",
      define:{"process.env.NODE_ENV":'"production"',"process.env.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE":'"1"',"process.env":"{}"},
      plugins:[{name:"fixture",setup(build) {
        build.onResolve({filter:/voice-fixture/},()=>({path:process.cwd()+"/voice-fixture.tsx"}));
        build.onLoad({filter:/voice-fixture/},()=>({loader:"tsx",contents}));
        build.onLoad({filter:/livevoice[/]pack[.]json$/},()=>({loader:"json",contents:JSON.stringify({sha256:"${sha256}",bytes:${source.length},mb:1})}));
        build.onLoad({filter:/[.]css$/},()=>({loader:"js",contents:""}));
      }}]});
    if(!out.success) throw Error(out.logs.join());
    await Bun.write(Bun.stdout,out.outputs[0]);
  `], { cwd: web, stdin: Buffer.from(fixture) });
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const browser = await launchChrome({ args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.addInitScript(() => {
      const state = window as unknown as { opened: number };
      state.opened = 0;
      window.AudioContext = class extends AudioContext {
        constructor(options?: AudioContextOptions) {
          super(options);
          state.opened++;
        }
      };
    });
    const outputs = () => page.evaluate(() => (window as unknown as { opened: number }).opened);
    let downloads = 0;
    const external: string[] = [];
    await context.route("**/*", route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== "https://voice.invalid") {
        external.push(url.origin);
        return route.abort();
      }
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: '<main></main><script type="module" src="/app.js"></script>' });
      if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript; charset=utf-8", body: bundle.stdout });
      if (url.pathname === "/api/chat") return route.fulfill({ json: { text: "Take one small step." } });
      if (url.pathname === "/api/flow/coach") return route.fulfill({ json: { ...request.postDataJSON(), allowed: true } });
      if (url.pathname === "/_next/static/livevoice/" + sha256 + ".js") {
        downloads++;
        return route.fulfill({ contentType: "text/javascript", body: source });
      }
      return route.fulfill({ status: 404 });
    });
    await page.goto("https://voice.invalid/");
    const answer = page.locator("#answer");
    const settings = page.locator("#settings");
    const download = settings.getByRole("button", { name: /Download voice/ });
    await download.waitFor();
    await page.evaluate(() => (window as unknown as { auto: () => Promise<void> }).auto());
    expect(downloads).toBe(0);
    expect(await outputs()).toBe(0);
    expect(await answer.innerText()).toContain("plain voice");
    // A partial response that never finishes must be cancellable from the answer.
    await page.evaluate((bytes) => {
      const original = window.fetch;
      window.fetch = async (_, options) => {
        window.fetch = original;
        return new Response(new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(Math.ceil(bytes / 2)));
            options?.signal?.addEventListener("abort", () => controller.error(Error("cancelled")));
          },
        }));
      };
    }, source.length);
    await download.click();
    await answer.getByText(/50%/).waitFor();
    await answer.getByRole("button", { name: "Cancel download" }).click();
    await download.waitFor();
    await download.click();
    const play = answer.getByRole("button", { name: "Read aloud" });
    await play.waitFor();
    expect(downloads).toBe(1);
    expect(await outputs()).toBe(1);
    await page.reload();
    const guide = page.locator(".tavi");
    const readClip = guide.getByText("Hear it", { exact: true });
    await readClip.click();
    await guide.locator("mark").waitFor();
    await play.click();
    const marked = answer.locator("mark");
    await answer.getByText("Pause", { exact: true }).click();
    expect(await page.evaluate(() => (window as unknown as { recording(): string | null }).recording())).toBeNull();
    expect(await marked.innerText()).toBe("First line.");
    await answer.getByText("Resume", { exact: true }).click();
    await answer.getByText("Second line.", { exact: true }).waitFor();
    await answer.getByText("Back one line").click();
    await answer.getByText("Speed 1×").click();
    expect(await marked.innerText()).toBe("First line.");
    await answer.getByText("Speed 1.2×").waitFor();
    await guide.getByText("Ask the Coach", { exact: true }).click();
    await guide.locator("textarea").fill("Where can I start?");
    await guide.getByText("Ask and listen", { exact: true }).click();
    await guide.locator("mark").waitFor();
    expect(await guide.locator("mark").innerText()).toBe("Take one small step.");
    expect(await marked.count()).toBe(0);
    expect(await outputs()).toBe(1);
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<a href="tel:101">101</a>'));
    await guide.locator("mark").waitFor({ state: "detached" });
    await play.waitFor();
    const other = await context.newPage();
    await page.goto("https://voice.invalid/?windows");
    await other.goto("https://voice.invalid/?windows");
    const second = other.locator("#answer");
    await second.getByRole("button", { name: "Read aloud" }).waitFor();
    await play.click();
    await marked.waitFor();
    // Hold this line until interrupted, even if the background page renders slowly.
    await answer.getByText("Pause", { exact: true }).evaluate(button => button.click());
    await answer.getByText("Resume", { exact: true }).waitFor();
    await second.getByRole("button", { name: "Read aloud" }).click();
    await second.locator("mark").waitFor();
    await marked.waitFor({ state: "detached", timeout: 1000 });
    await other.close();
    await settings.getByText("Delete downloaded voice").click();
    await download.waitFor();
    expect(await page.evaluate(() => caches.keys())).not.toContain("tempo-english-voice");
    await page.route("**/livevoice/*.js", route => route.fulfill({ status: 404 }), { times: 1 });
    await download.click();
    await answer.getByText(/isn’t available to download/).waitFor();
    expect(await answer.innerText()).toContain("plain voice");
    await page.evaluate(() => Object.defineProperty(navigator, "deviceMemory", { value: 1 }));
    await download.click();
    await settings.getByText(/enough memory/).waitFor();
    expect(await answer.innerText()).toContain("plain voice");
    expect(downloads).toBe(1);
    expect(external).toEqual([]);
  } finally { await browser.close(); }
}, 60_000);

test("nobody is heard and read to at the same time", async () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "document");
  const page = new EventTarget();
  Object.defineProperty(globalThis, "document", { value: page, configurable: true });
  try {
    const { registerSound, releaseSound } = await import("../../apps/web/lib/parts/livevoice/output?both" as string);
    const told: string[] = [];
    page.addEventListener("tempo:reading", () => told.push("the microphone closes"));
    registerSound(() => told.push("the voice stops"));
    expect(told).toEqual(["the microphone closes"]);
    page.dispatchEvent(new Event("tempo:listening"));
    expect(told).toEqual(["the microphone closes", "the voice stops"]);
    page.dispatchEvent(new Event("tempo:listening"));
    releaseSound();
    expect(told).toHaveLength(2);
  } finally {
    if (before) Object.defineProperty(globalThis, "document", before);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
