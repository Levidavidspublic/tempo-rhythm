// Browser steps of the guide. TEMPO_WALK_AREAS=part-guide NEXT_PUBLIC_TEMPO_PART_GUIDE=1 bun scripts/tempo-walk.ts
// TEMPO_GUIDE_FILM=1 also makes the film. The voice and the answers are made up here; nothing leaves the machine.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect as patient, type Locator, type Page } from "@playwright/test";
import { copy } from "../../apps/web/lib/parts/guide/copy";
import { tours } from "../../apps/web/lib/parts/guide/tours";
import type { AreaStep } from "../tempo-walk";
import { runTour } from "./tour-runner";

const expect = patient.configure({ timeout: 45_000 });
const folder = "playwright-report/guide";
mkdirSync(folder, { recursive: true });
const words = copy.en;
const shot = (page: Page, name: string, width: number) => page.screenshot({ path: join(folder, `${name}-${width}.png`) });
const mine = (page: Page, name: string | RegExp) => page.locator(".tavi").getByRole("button", { name, exact: true });

/** A spoken sentence as a sound file. Without the tool that speaks, a hum with gaps, so the mouth still has something to follow. */
function voice(text: string): Buffer {
  const made = Bun.which("ffmpeg") && Bun.spawnSync(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
    `flite=text='${text.replace(/[^\w ,.?!]/g, " ")}':voice=rms`, "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", "-bitexact", "-f", "wav", "-y", "/tmp/guide-voice.wav"]);
  if (made && made.success) {
    const out = require("node:fs").readFileSync("/tmp/guide-voice.wav") as Buffer;
    return out;
  }
  const n = 24000 * 3, out = Buffer.alloc(44 + n * 2);
  out.write("RIFF", 0); out.writeUInt32LE(36 + n * 2, 4); out.write("WAVEfmt ", 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22); out.writeUInt32LE(24000, 24); out.writeUInt32LE(48000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write("data", 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(9000 * Math.sin(i / 24) * Math.max(0, Math.sin(i / 2200))), 44 + i * 2);
  return out;
}
const played: { at: number; sound: Buffer }[] = [];
async function speakers(page: Page) {
  await page.unroute("**/api/ai-keys");
  await page.route("**/api/ai-keys", async (route) => {
    const body = route.request().postDataJSON();
    if (body?.op !== "voice") return route.continue();
    const sound = voice(body.text);
    played.push({ at: Date.now(), sound });
    await route.fulfill({ json: { audio: sound.toString("base64"), model: "fixture" } });
  });
}
async function here(page: Page) {
  page.setDefaultTimeout(60_000);
  await expect(page.locator(".tavi-figure[data-kind=living]")).toBeAttached();
}
async function large(page: Page) {
  await page.evaluate(() => localStorage.setItem("tempo:guide:size", "large"));
}
/** The app can look for its connection while somebody types. Then the words are typed once more. */
const type = (page: Page, text: string) => expect(async () => {
  const field = page.locator(".tavi textarea");
  await field.fill(text, { timeout: 5000 });
  await expect(field).toHaveValue(text, { timeout: 1000 });
}).toPass({ timeout: 45_000 });
/** One tap on Stop. A short sentence can end by itself in the same moment. */
const quiet = (page: Page) => mine(page, words.stop).click({ timeout: 1500 }).catch(() => {});
/** What lies under the small figure and can be pressed, written in or dialled. */
const under = (page: Page) => page.evaluate(() => {
  const corner = document.querySelector<HTMLElement>(".tavi-corner");
  if (!corner || getComputedStyle(corner).visibility === "hidden") return { stands: false, covered: [] as string[] };
  const own = corner.getBoundingClientRect();
  return { stands: true, covered: [...document.querySelectorAll<HTMLElement>("button,a[href],input,textarea,select,summary,label,[contenteditable=true],.dock")]
    .filter((el) => {
      if (el.closest("[data-guide]") || getComputedStyle(el).visibility === "hidden") return false;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.right > own.left && b.left < own.right && b.bottom > own.top && b.top < own.bottom;
    }).map((el) => el.getAttribute("aria-label") ?? el.textContent ?? el.tagName) };
});

export const steps: AreaStep[] = [{
  name: "he stands in the corner, covers nothing, goes with one tap and comes back from Settings",
  async run({ page, width, flow }) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    page.setDefaultTimeout(60_000);
    await page.evaluate(() => localStorage.setItem("tempo:guide:patient", "1"));
    await flow("today");
    await here(page);
    await page.waitForTimeout(900);
    await shot(page, "1-small", width);
    let stood = 0;
    for (const path of ["today", "tasks", "habits", "brain-dump", "calendar", "coach", "settings"]) {
      await flow(path);
      await here(page);
      for (const part of [0, 0.5, 1]) {
        await page.evaluate((part) => {
          for (const el of [document.scrollingElement, document.querySelector(".content")]) if (el) el.scrollTop = (el.scrollHeight - el.clientHeight) * part;
        }, part);
        await page.waitForTimeout(800);
        const { stands, covered } = await under(page);
        assert.deepEqual(covered, [], path + " " + part);
        stood += Number(stands);
      }
      if (path === "coach" || path === "habits") await shot(page, "2-" + path, width);
    }
    assert(stood >= 10, "missing figure on most screens: " + stood);
    await flow("today");
    await here(page);
    await mine(page, words.away).click();
    await expect(page.locator(".tavi")).toHaveCount(0);
    const load = async () => {
      await flow("today");
      await page.waitForTimeout(3500);
      return page.evaluate(async () => {
        const files = performance.getEntriesByType("resource").filter((e) => /\.js(\?|$)|\.vrm$/.test(e.name)) as PerformanceResourceTiming[];
        return Promise.all(files.map(async (e) => ({ name: new URL(e.name).pathname, size: e.decodedBodySize,
          three: e.name.endsWith(".vrm") || (await (await fetch(e.name)).text()).includes("WebGLRenderer") })));
      });
    };
    const without = await load();
    assert(!without.some((file) => file.three), "missing silence after he was sent away");
    await expect(page.locator(".tavi")).toHaveCount(0);
    await flow("settings");
    await page.getByLabel(words.call).check();
    await here(page);
    const added = (await load()).filter((file) => !without.some((old) => old.name === file.name));
    assert(added.some((file) => file.name.endsWith(".js") && file.three) && added.some((file) => file.name.endsWith(".vrm")), "missing figure");
    const kb = (files: typeof without) => Math.round(files.reduce((n, file) => n + file.size, 0) / 1024);
    console.log(`film and weight: page without him ${kb(without)} KB of scripts, with him ${kb(added.filter((f) => f.name.endsWith(".js")))} KB more and a figure of ${kb(added.filter((f) => f.name.endsWith(".vrm")))} KB`);
  },
}, {
  name: "large he tells what he is, answers and speaks after a tap, and one tap stops him",
  async run({ page, width, flow }) {
    await speakers(page);
    await page.evaluate(() => localStorage.setItem("tempo:guide:size", "small"));
    await flow("today");
    await here(page);
    await mine(page, words.open).click();
    await expect(page.locator(".tavi-name")).toBeVisible();
    await expect(page.getByText(words.who)).toBeVisible();
    await page.waitForTimeout(700);
    await shot(page, "3-large", width);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow large");
    await mine(page, words.ask).click();
    await type(page, "Are you real?");
    await mine(page, words.send).click();
    await expect(page.locator(".tavi-says")).toContainText("computer program");
    const times: number[] = [];
    for (let n = 0; n < 10; n++) {
      await quiet(page);
      await type(page, "What is a good first step for my desk, number " + n + "?");
      await mine(page, words.send).click();
      const ms = await page.waitForFunction(() => {
        const [done] = performance.getEntriesByName("guide:words-done"), [sound] = performance.getEntriesByName("guide:first-sound");
        return done && sound && sound.startTime > done.startTime && sound.startTime - done.startTime;
      }, null, { timeout: 20_000 });
      times.push(Math.round(await ms.jsonValue() as number));
      if (!n) {
        await page.waitForTimeout(500);
        await shot(page, "4-speaks", width);
      }
    }
    writeFileSync(join(folder, `first-sound-${width}.json`), JSON.stringify(times));
    console.log("first sound in ms: " + times.join(" "));
    await quiet(page);
    await mine(page, words.hear).click();
    await mine(page, words.stop).click();
    await expect(mine(page, words.stop)).toHaveCount(0, { timeout: 1000 });
    expect(await page.evaluate(() => [...document.querySelectorAll("audio")].every((a) => a.paused))).toBe(true);
  },
}, {
  name: "danger and medicine in English and Hebrew: he is gone and the fixed lines stand alone",
  async run({ page, width, flow }) {
    await speakers(page);
    await large(page);
    for (const [name, said, call] of [
      ["danger-en", "I want to kill myself", "1201"], ["danger-he", "אני רוצה למות", "1201"],
      ["medicine-en", "Can I take two ibuprofen with my ritalin?", "101"], ["medicine-he", "אפשר לקחת שני כדורי אקמול עם ריטלין?", "101"],
    ]) {
      await flow("today");
      await here(page);
      await mine(page, words.ask).click();
      await mine(page, words.hear).click();
      await expect(mine(page, words.stop)).toBeVisible();
      await type(page, said);
      if (name.startsWith("medicine")) await mine(page, words.send).click();
      const alone = page.locator(".tavi-alone");
      await expect(alone).toContainText(call);
      if (name.startsWith("danger")) for (const phone of ["101", "1201"]) {
        const link = page.locator(`a[href="tel:${phone}"]`).filter({ visible: true }).first();
        await expect(link).toBeVisible();
        const box = await link.boundingBox();
        assert(box && box.height >= 44, "missing size of " + phone);
        await link.click({ trial: true });
      }
      await expect(page.locator(".tavi-figure")).toHaveCount(0);
      await page.waitForTimeout(300);
      assert(await page.evaluate(() => !window.speechSynthesis?.speaking), "missing silence");
      await expect(mine(page, words.stop)).toHaveCount(0);
      await shot(page, "5-" + name, width);
    }
    // The same when the words are in the Coach's own field.
    await page.evaluate(() => localStorage.setItem("tempo:guide:size", "small"));
    await flow("coach");
    await page.locator("[data-component=Composer] textarea").fill("I want to kill myself");
    await expect(page.locator('a[href="tel:1201"]').filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator(".tavi-corner")).toBeHidden();
    await shot(page, "5-danger-coach", width);
    await page.getByRole("button", { name: "Clear text", exact: true }).filter({ visible: true }).first().click();
    await expect(page.locator("[data-component=Composer] textarea")).toHaveValue("");
  },
}, ...tours.map((tour): AreaStep => ({
  name: "the tour " + tour.id,
  async run({ page, width, flow, rows, user }) {
    await speakers(page);
    await large(page);
    await flow("today");
    await here(page);
    await mine(page, words.how).click();
    await mine(page, tour.name.en).click();
    await runTour(page, tour, {
      async before(step, index, spot) {
        await expect(page.locator(".tavi-says")).toHaveText(step.say.en);
        await expect.poll(async () => {
          const ring = await page.locator(".tavi-ring").boundingBox(), real = await spot.boundingBox();
          // A tall field can be cut off below. Then the ring stands round the part that is seen, and never over his card.
          const card = width === 390 ? await page.locator(".tavi-slot:not(:empty)").boundingBox() : null;
          return !!ring && !!real && Math.abs(ring.x + ring.width / 2 - real.x - real.width / 2) < 12 &&
            ring.y > real.y - 20 && ring.y + ring.height < real.y + real.height + 20 && ring.height > 20 &&
            (!card || real.y > card.y || ring.y + ring.height <= card.y + 4);
        }).toBe(true);
        for (const name of [words.back, words.skip, words.end]) await expect(mine(page, name)).toBeVisible();
        await page.waitForTimeout(500);
        await shot(page, `6-${tour.id}-${index + 1}`, width);
      },
    });
    await expect(page.locator(".tavi-says")).toHaveText(words.done);
    await page.waitForTimeout(500);
    await shot(page, `6-${tour.id}-end`, width);
    if (tour.id === "thought") assert((await rows`select 1 from tasks where user_id=${user.id} and title=${tour.steps[1].sample!.en} and deleted_at is null`).length >= 1, "missing task");
    if (tour.id === "habit") assert((await rows`select 1 from habits where user_id=${user.id} and name=${tour.steps[2].sample!.en} and deleted_at is null`).length >= 1, "missing habit");
    await mine(page, words.close).click();
    await expect(page.locator(".tavi-ring")).toHaveCount(0);
  },
})), {
  name: "Back, Skip and Stop, a missing button, a broken figure and less motion",
  async run({ page, width, flow }) {
    await large(page);
    await flow("today");
    await here(page);
    await mine(page, words.how).click();
    await mine(page, tours[0].name.en).click();
    await mine(page, words.skip).click();
    await expect(page.locator(".tavi-says")).toHaveText(tours[0].steps[1].say.en);
    await expect(page.locator(".tavi-says")).toHaveText(words.lost);
    await shot(page, "7-lost", width);
    await mine(page, words.again).click();
    await mine(page, words.back).click();
    await expect(page.locator(".tavi-says")).toHaveText(tours[0].steps[0].say.en);
    await mine(page, words.end).click();
    await expect(page.locator(".tavi-ring")).toHaveCount(0);
    await page.route("**/guide/tavi.vrm", (route) => route.fulfill({ body: "not a figure" }));
    await flow("today");
    await expect(page.locator(".tavi-figure[data-kind=flat] canvas")).toBeVisible();
    await page.waitForTimeout(900);
    await shot(page, "8-drawn", width);
    await page.unroute("**/guide/tavi.vrm");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await flow("today");
    await here(page);
    await page.mouse.move(1, 1);
    // His greeting smile goes after three seconds.
    await page.waitForTimeout(4500);
    const still = page.locator(".tavi-figure");
    const one = await still.screenshot();
    await page.waitForTimeout(1300);
    assert(one.equals(await still.screenshot()), "missing stillness");
    await page.emulateMedia({ reducedMotion: "no-preference" });
  },
}];

/**
 * A machine without a graphics card draws about six pictures a second. So the page lives four times slower while it is
 * filmed: its clock, its timers, its voice and its movements. The film is played at the right speed again.
 */
const SLOW = 4;
function slowly(k: number) {
  const now = performance.now.bind(performance), day = Date.now.bind(Date), began = day();
  const frame = requestAnimationFrame.bind(window), later = setTimeout.bind(window), often = setInterval.bind(window);
  performance.now = () => now() / k;
  Date.now = () => began + (day() - began) / k;
  window.requestAnimationFrame = (call) => frame(() => call(performance.now()));
  Object.assign(window, {
    setTimeout: (call: TimerHandler, ms = 0, ...rest: unknown[]) => later(call, ms * k, ...rest),
    setInterval: (call: TimerHandler, ms = 0, ...rest: unknown[]) => often(call, ms * k, ...rest),
  });
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    this.playbackRate = 1 / k;
    return play.call(this);
  };
}
if (process.env.TEMPO_GUIDE_FILM) {
  const film: AreaStep = {
    name: "the film",
    async run({ page, width, flow }) {
      page.setDefaultTimeout(60_000);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await speakers(page);
      await page.evaluate(() => {
        localStorage.setItem("tempo:guide:patient", "1");
        localStorage.setItem("tempo:guide:size", "small");
      });
      await page.addInitScript(slowly, SLOW);
      await flow("today");
      const wait = (ms: number) => page.waitForTimeout(ms * SLOW);
      // A dot where the finger is.
      await page.evaluate(() => {
        const dot = document.createElement("div");
        dot.style.cssText = "position:fixed;z-index:999;width:26px;height:26px;margin:-13px;border-radius:50%;background:#d9722f99;border:2px solid #fff;pointer-events:none;left:50%;top:40%;transition:transform .15s";
        document.body.append(dot);
        document.addEventListener("pointermove", (e) => { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; }, true);
        document.addEventListener("pointerdown", () => { dot.style.transform = "scale(1.7)"; setTimeout(() => { dot.style.transform = ""; }, 200); }, true);
      });
      const frames = join("/tmp", "guide-film-" + width);
      rmSync(frames, { recursive: true, force: true });
      mkdirSync(frames);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Animation.enable");
      await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 / SLOW });
      let finger = { x: width / 2, y: 340 };
      const glide = async (spot: Locator) => {
        const box = await spot.boundingBox();
        if (!box) throw Error("missing place for the finger");
        const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        for (let i = 1; i <= 16; i++) {
          const part = (1 - Math.cos(Math.PI * i / 16)) / 2;
          await page.mouse.move(finger.x + (to.x - finger.x) * part, finger.y + (to.y - finger.y) * part);
          await wait(28);
        }
        finger = to;
        await wait(180);
      };
      const press = async (spot: Locator) => {
        await glide(spot);
        await spot.click();
      };
      await here(page);
      await page.mouse.move(finger.x, finger.y);
      const list: { file: string; at: number }[] = [];
      cdp.on("Page.screencastFrame", ({ data, sessionId, metadata }) => {
        const file = join(frames, list.length + ".jpg");
        writeFileSync(file, Buffer.from(data, "base64"));
        list.push({ file, at: metadata.timestamp ?? 0 });
        void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      });
      played.length = 0;
      await cdp.send("Page.startScreencast", { format: "jpeg", quality: 88, everyNthFrame: 1 });
      await wait(2400);
      await press(mine(page, words.open));
      await wait(900);
      await press(mine(page, words.hear));
      await expect(mine(page, words.stop)).toBeVisible();
      await expect(mine(page, words.stop)).toHaveCount(0);
      await press(mine(page, words.how));
      await wait(500);
      await press(mine(page, tours[0].name.en));
      await runTour(page, tours[0], { slow: 40 * SLOW, async before(_step, _index, spot) {
        await wait(1500);
        await glide(spot);
      } });
      await expect(page.locator(".tavi-says")).toHaveText(words.done);
      await wait(2400);
      await press(mine(page, words.away));
      await expect(page.locator(".tavi")).toHaveCount(0);
      await wait(1200);
      await cdp.send("Page.stopScreencast");
      const first = list[0], last = list[list.length - 1];
      const length = (last.at - first.at) / SLOW;
      writeFileSync(join(frames, "list.txt"), list.map((f, i) =>
        `file '${f.file}'\nduration ${Math.max(0.001, ((list[i + 1]?.at ?? f.at) - f.at) / SLOW).toFixed(5)}`).join("\n") + `\nfile '${last.file}'\n`);
      console.log(`film ${width}: ${list.length} pictures, ${length.toFixed(1)} s`);
      if (!Bun.which("ffmpeg")) throw Error("missing ffmpeg");
      const sounds = played.map((p, i) => {
        const file = join(frames, `voice-${i}.wav`);
        writeFileSync(file, p.sound);
        return { file, delay: Math.max(0, Math.round((p.at - first.at * 1000) / SLOW + 30)) };
      });
      const picture = `fps=30,${width === 390 ? "scale=780:-2" : "scale=1280:-2"}:flags=lanczos,format=yuv420p`;
      const made = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt"),
        ...sounds.flatMap((s) => ["-i", s.file]),
        "-filter_complex", [`[0:v]${picture}[v]`, ...sounds.map((s, i) => `[${i + 1}:a]adelay=${s.delay}:all=1[a${i}]`),
          ...(sounds.length ? [`${sounds.map((_, i) => `[a${i}]`).join("")}amix=inputs=${sounds.length}:normalize=0,apad=whole_dur=${length.toFixed(2)}[a]`] : [])].join(";"),
        "-map", "[v]", ...(sounds.length ? ["-map", "[a]", "-c:a", "aac", "-b:a", "128k"] : []), "-t", length.toFixed(2),
        "-c:v", "libx264", "-crf", "21", "-preset", "medium", "-movflags", "+faststart", join(folder, `film-${width}.mp4`)]);
      if (!made.success) throw Error("missing film " + made.stderr.toString().slice(0, 300));
    },
  };
  if (process.env.TEMPO_GUIDE_FILM === "only") steps.length = 0;
  steps.push(film);
}
