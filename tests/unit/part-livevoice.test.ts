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
      <Guide uid="one" lang="en" still go={()=>{}} />
    </NoticeOwner.Provider></LocaleProvider>);
  `;
  const bundle = Bun.spawnSync([process.execPath, "-e", `
    const contents = await Bun.stdin.text();
    const out = await Bun.build({entrypoints:["./voice-fixture.tsx"],target:"browser",
      define:{"process.env.NODE_ENV":'"production"',"process.env.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE":'"1"',"process.env":"{}"},
      plugins:[{name:"fixture",setup(build) {
        build.onResolve({filter:/voice-fixture/},()=>({path:process.cwd()+"/voice-fixture.tsx"}));
        build.onLoad({filter:/voice-fixture/},()=>({loader:"tsx",contents}));
        build.onLoad({filter:/livevoice[/]pack[.]json$/},()=>({loader:"json",contents:JSON.stringify({sha256:"${sha256}",mb:1})}));
        build.onLoad({filter:/[.]css$/},()=>({loader:"js",contents:""}));
      }}]});
    if(!out.success) throw Error(out.logs.join());
    await Bun.write(Bun.stdout,out.outputs[0]);
  `], { cwd: web, stdin: Buffer.from(fixture) });
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const browser = await launchChrome({ args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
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
    await page.route("**/*", route => {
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
    await settings.getByText("Delete downloaded voice").click();
    await download.waitFor();
    expect(await page.evaluate(() => caches.keys())).not.toContain("tempo-english-voice");
    await page.evaluate(() => Object.defineProperty(navigator, "deviceMemory", { value: 1 }));
    await download.click();
    await settings.getByText(/enough memory/).waitFor();
    expect(await answer.innerText()).toContain("plain voice");
    expect(downloads).toBe(1);
    expect(external).toEqual([]);
  } finally { await browser.close(); }
}, 60_000);
