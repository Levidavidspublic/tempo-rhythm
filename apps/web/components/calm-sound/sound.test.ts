import { build } from "bun";
import { expect, test } from "bun:test";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

test("renders 25 minutes of each noise and coordinates overlapping speech holds", async () => {
  const bundle = await build({
    entrypoints: [`${import.meta.dir}/sound.ts`],
    target: "browser",
  });
  if (!bundle.success) throw new Error(bundle.logs.join("\n"));
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    const results = await page.evaluate(
      async (url) => {
        const { createCalmSound }: typeof import("./sound") = await import(url);
        const rate = 12000;
        function rms(pcm: Float32Array, start: number, duration = 0.05) {
          let sum = 0;
          const first = Math.round(start * rate);
          const length = Math.round(duration * rate);
          for (let i = first; i < first + length; i++) sum += pcm[i] ** 2;
          return Math.sqrt(sum / length);
        }
        const runs = [];
        for (const kind of ["brown", "pink", "rain"] as const) {
          const ctx = new OfflineAudioContext(1, rate * 1501, rate);
          const sound = createCalmSound(() => ctx);
          sound.choose(kind);
          sound.setMinutes(25);
          sound.setVolume(60);
          sound.play();
          const pcm = (await ctx.startRendering()).getChannelData(0);
          let minimum = Infinity;
          let delta = 0;
          for (let i = 0; i < 1500 * 20; i++) minimum = Math.min(minimum, rms(pcm, i / 20));
          for (let i = 1; i < rate * 10; i++) delta += (pcm[i] - pcm[i - 1]) ** 2;
          const level = rms(pcm, 1, 10);
          runs.push({
            kind,
            minimum,
            level,
            roughness: Math.sqrt(delta / (10 * rate)) / level,
            fading: rms(pcm, 1499.9),
            after: rms(pcm, 1500, 1),
          });
          sound.dispose();
        }

        const ctx = new OfflineAudioContext(1, rate * 62, rate);
        const sound = createCalmSound(() => ctx);
        sound.setMinutes(1);
        sound.play();
        const pause = [1, 1.3, 2, 3, 4, 5, 59, 61].map((s) => ctx.suspend(s));
        const gap = ctx.suspend(1.6);
        const interrupt = ctx.suspend(7);
        const abort = ctx.suspend(8);
        const rendered = ctx.startRendering();
        await pause[0];
        const first = sound.beforeSpeech();
        const second = sound.beforeSpeech();
        const quiet = first.ready.then(() => ctx.currentTime);
        await ctx.resume();
        await pause[1];
        const readyAt = await quiet;
        await second.ready;
        first.state("playing");
        first.complete();
        first.state("idle");
        first.finish();
        second.state("playing");
        second.state("idle"); // Producer still open between sentences.
        await ctx.resume();
        await gap;
        second.state("playing"); // Device fallback for the final sentence.
        second.complete();
        sound.choose("rain");
        sound.setVolume(70);
        await ctx.resume();
        await pause[2];
        second.state("idle");
        await ctx.resume();
        await pause[3];
        const cancelled = sound.beforeSpeech();
        await ctx.resume();
        await pause[4];
        cancelled.state("unavailable");
        await ctx.resume();
        await pause[5];
        sound.setVolume(35);
        await ctx.resume();
        await interrupt;
        const turn = sound.beforeSpeech();
        turn.state("playing");
        await ctx.resume();
        await abort;
        await turn.ready;
        turn.finish();
        await ctx.resume();
        await pause[6];
        const late = sound.beforeSpeech();
        await ctx.resume();
        await pause[7];
        late.finish();
        await ctx.resume();
        const pcm = (await rendered).getChannelData(0);
        sound.dispose();
        const stopped = new OfflineAudioContext(1, rate * 3, rate);
        const old = createCalmSound(() => stopped);
        old.play();
        const cut = stopped.suspend(1);
        const ending = stopped.startRendering();
        await cut;
        const interrupted = old.beforeSpeech();
        old.stop();
        await interrupted.ready;
        interrupted.finish();
        await stopped.resume();
        const afterStop = rms((await ending).getChannelData(0), 1.1, 1.9);
        old.dispose();
        return {
          runs,
          afterStop,
          readyAt,
          before: rms(pcm, 0.6),
          fading: rms(pcm, 1.04, 0.02),
          muted: rms(pcm, 1.15, 0.84),
          resumed: rms(pcm, 2.4, 0.5),
          cancelled: rms(pcm, 3.2, 0.7),
          restored: rms(pcm, 4.4, 0.5),
          half: rms(pcm, 5.4, 0.5),
          interruption: rms(pcm, 7.2, 0.7),
          afterCancel: rms(pcm, 8.3, 0.5),
          expired: rms(pcm, 59.2, 2.8),
        };
      },
      `data:text/javascript;base64,${Buffer.from(await bundle.outputs[0].text()).toString("base64")}`
    );
    process.stdout.write(`${JSON.stringify(results)}\n`);
    for (const run of results.runs) {
      expect(run.minimum).toBeGreaterThan(0);
      expect(run.fading).toBeLessThan(run.level / 4);
      expect(run.after).toBe(0);
    }
    const [brown, pink, rain] = results.runs;
    expect(brown.roughness).toBeLessThan(pink.roughness);
    expect(pink.roughness).toBeLessThan(rain.roughness);
    expect(results.readyAt).toBeGreaterThanOrEqual(1.08);
    expect(results.before).toBeGreaterThan(0);
    expect(results.fading).toBeGreaterThan(0);
    expect(results.muted).toBe(0);
    expect(results.cancelled).toBe(0);
    expect(results.resumed).toBeGreaterThan(0);
    expect(results.restored / results.resumed).toBeCloseTo(1, 0);
    expect(results.half / results.restored).toBeCloseTo(0.5, 1);
    expect(results.afterStop).toBe(0);
    expect(results.interruption).toBe(0);
    expect(results.afterCancel).toBeGreaterThan(0);
    expect(results.expired).toBe(0);
  } finally {
    await browser.close();
  }
}, 60000);
