// Lead run from the repo root: ../heavy bun test apps/web/lib/voice-measure.test.ts
import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { launchChrome } from "../../../tests/unit/launch-chrome";
import { LINES } from "./ai/dose-lines";
import { voiceTurn } from "./voice-device";

type Host = Window & { probe: typeof import("./voice-probe").probe };

test("offline dictation to Infron to Pocket measures cold and warm rendered sound", async () => {
  const bundle = spawnSync([process.execPath, "build", "./voice-probe.ts", "--target=browser",
    "--define", 'process.env.NODE_ENV="production"'], { cwd: import.meta.dir });
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(4000);
    const access: { mode: "wrong owner" | "stale" | "denied" | "pending" | "allowed" } = { mode: "wrong owner" };
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const unexpected: string[] = [];
    await page.route("**/*", async route => {
      const request = route.request();
      if (request.url() === "https://voice.invalid/") {
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      }
      if (request.url() === "https://voice.invalid/api/flow/coach") {
        const body = request.postDataJSON();
        const { op, version, owner } = body;
        if (request.method() === "POST" && Object.keys(body).sort().join() === "op,owner,version" &&
          op === "first_words" && owner === "example") {
          const { mode } = access;
          if (mode === "pending") await pending;
          return route.fulfill({ json: {
            owner: mode === "wrong owner" ? "other" : owner,
            version: mode === "stale" ? "previous" : version,
            allowed: mode !== "denied",
          } });
        }
      }
      unexpected.push(request.method());
      return route.abort();
    });
    await page.goto("https://voice.invalid/");
    await page.addScriptTag({ content: bundle.stdout.toString(), type: "module" });
    const button = page.getByRole("button", { name: "Dictate a sentence" });
    const status = page.getByRole("status");
    const state = () => page.evaluate(() => (window as unknown as Host).probe.state());
    const result = (final: boolean) => page.evaluate(done => (window as unknown as Host).probe.result(done), final);
    for (const mode of ["wrong owner", "stale", "denied"] as const) {
      access.mode = mode;
      const response = page.waitForResponse("**/api/flow/coach");
      await button.press("Space");
      await response;
      await status.filter({ hasText: "Voice access is unavailable" }).waitFor();
      expect((await state()).starts).toBe(0);
    }
    access.mode = "pending";
    const checking = page.waitForRequest("**/api/flow/coach");
    await button.press("Space");
    await checking;
    await status.filter({ hasText: "Checking voice access" }).waitFor();
    await page.getByRole("button", { name: "Cancel dictation" }).press("Enter");
    await status.filter({ hasText: "draft is unchanged" }).waitFor();
    const late = page.waitForResponse("**/api/flow/coach");
    release();
    await (await late).finished();
    expect(await state()).toEqual({ starts: 0, draft: "Keep this line.\n" });
    access.mode = "allowed";
    await button.press("Enter");
    await status.filter({ hasText: "Listening" }).waitFor();
    await result(false);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await status.filter({ hasText: "draft is unchanged" }).waitFor();
    await result(true);
    expect((await state()).draft).toBe("Keep this line.\n");
    await button.press("Space");
    await status.filter({ hasText: "Listening" }).waitFor();
    await page.evaluate(() => (window as unknown as Host).probe.staleResult());
    expect((await state()).draft).toBe("Keep this line.\n");
    const cancel = page.getByRole("button", { name: "Cancel dictation" });
    expect(await cancel.getAttribute("aria-describedby")).toBe(await status.getAttribute("id"));
    expect(await status.getAttribute("aria-atomic")).toBe("true");
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        document.getAnimations().length === 0)).toBe(true);
      for (const control of [cancel, status]) {
        expect(await control.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
      }
    }
    await result(true);
    await status.filter({ hasText: "Review before sending" }).waitFor();
    expect(await button.evaluate(el => el === document.activeElement)).toBe(true);
    expect(await button.getAttribute("aria-describedby")).toBe(await status.getAttribute("id"));
    expect(await state()).toEqual({ starts: 2, draft: "Keep this line.\n  Where do I start?  " });

    const { setupMs, runs, mutedRejected } = await page.evaluate(() => (window as unknown as Host).probe.measure());
    const warm = runs.slice(1).map(run => run.firstSoundMs).sort((a, b) => a - b);
    const coldMs = runs[0].firstPcmMs;
    const targetMs = 1200;
    process.stdout.write(JSON.stringify({
      kind: "offline-rendered-pcm", mutedRejected, setupMs, coldMs, coldWithinTarget: coldMs <= targetMs,
      warmRuns: warm.length, medianMs: (warm[4] + warm[5]) / 2, maxMs: warm[9], targetMs,
      warmWithinTarget: warm[9] <= targetMs, first: runs[0],
    }) + "\n");
    expect(mutedRejected).toBe(true);
    expect(unexpected).toEqual([]);
    expect(warm).toHaveLength(10);
    for (const run of runs) {
      expect(run.firstSoundMs).toBeGreaterThan(0);
      expect(run.firstQuantumMs).toBeLessThanOrEqual(run.firstPcmMs);
      expect(run.finishMs).toBeLessThanOrEqual(run.firstQuantumMs);
      expect(run.hearMs + run.thinkMs + run.speakMs).toBeCloseTo(run.firstSoundMs, 3);
      expect(run.rendered).toHaveLength(2);
      // Three and two words respectively, at 20 ms per frame, excluding near-zero samples.
      expect(run.rendered[0]).toBeGreaterThan(45);
      expect(run.rendered[1]).toBeGreaterThan(28);
    }
    expect(warm[9]).toBeLessThanOrEqual(targetMs);
  } finally {
    await browser.close();
  }
}, 30000);

test("crisis help remains readable when playback fails before first sound", async () => {
  const draft = "  I swallowed a bottle of pills.  ";
  const displayed: string[][] = [];
  let requests = 0;
  let attempts = 0;
  const turn = voiceTurn({
    async hear() { return draft; },
    think() { requests++; throw Error("Unexpected request"); },
    async speak() { attempts++; throw Error("Device unavailable"); },
  }, new AbortController().signal, [], (words, reply) => displayed.push([words, reply]));
  await expect(turn).rejects.toThrow("Playback unavailable");
  expect(requests).toBe(0);
  expect(attempts).toBe(1);
  expect(displayed.at(-1)).toEqual([draft, LINES.emergency[0]]);
});
