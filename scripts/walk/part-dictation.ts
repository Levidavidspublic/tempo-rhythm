import { expect, type Locator } from "@playwright/test";
import { packs, voiceFile } from "../../apps/web/lib/ear/packs";
import { look } from "./look-day";
import type { AreaStep, AreaWalk } from "../tempo-walk";

// Every place with a field gets the same button. The packs are large, so a worker of this walk says the words.
// The real one is tried with real sound by scripts/ear-sound.ts.
const files = [...Object.values(packs), voiceFile].map(({ file, sha256 }) => "/ear/" + file + "?" + sha256.slice(0, 12));
const hearing = (words: string) => `onmessage = ({ data }) => {
  if (data.type === "load") postMessage({ type: "ready" });
  if (data.type === "start") setTimeout(() => postMessage({ type: "soFar", words: " Call the dentist" }), 200);
  if (data.type === "finish") { postMessage({ type: "final", words: ${JSON.stringify(words)} }); postMessage({ type: "done" }); }
};`;
const sentence = "Call the dentist on Thursday at quarter past four.";

/** The real files must be let through the entrance for a signed-in person. The packs are not built for a walk. */
async function served(page: AreaWalk["page"]) {
  for (const [file, type] of [["worker.js", "javascript"], ["microphone.js", "javascript"], ["tinyasr.wasm", "wasm"], ["tinyasr-relaxed.wasm", "wasm"]]) {
    const reply = await page.request.get(new URL("/ear/" + file, page.url()).href);
    expect([file, reply.status(), reply.headers()["content-type"]]).toEqual([file, 200, expect.stringContaining(type)]);
  }
  expect((await page.request.get(new URL("/ear/LICENSE.txt", page.url()).href)).status()).toBe(404);
}
async function prepare(page: AreaWalk["page"], words = " " + sentence) {
  await page.unroute("**/ear/worker.js").catch(() => {});
  await page.route("**/ear/worker.js", (route) => route.fulfill({ contentType: "text/javascript", body: hearing(words) }));
  await page.evaluate(async (all) => {
    localStorage.setItem("tempo:ear:lang", "en");
    const kept = await caches.open("tempo-ear-1");
    for (const file of all) await kept.put(file, new Response("pack"));
    navigator.mediaDevices.getUserMedia = async () => {
      const room = new AudioContext();
      const end = room.createMediaStreamDestination();
      const tone = room.createOscillator();
      tone.connect(end);
      tone.start();
      return end.stream;
    };
  }, files);
}
async function picture(walk: AreaWalk, name: string) {
  expect(await walk.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const folder = process.env.TEMPO_WALK_PICTURES;
  if (folder) await walk.page.screenshot({ path: `${folder}/speaking-${name}-${walk.width}.png` });
}
/** Press, see the words while they come, stop, and find them in the field. Nothing is sent by it. */
async function speak(walk: AreaWalk, name: string, place: Locator, field: Locator, start = "") {
  await prepare(walk.page);
  const button = place.locator(".ear-button:visible").first();
  await button.scrollIntoViewIfNeeded();
  const size = await button.boundingBox();
  expect([size?.width, size?.height]).toEqual([48, 48]);
  await button.click();
  await expect(place.getByText("Listening. Speak now.")).toBeVisible();
  await expect(field).toHaveValue(start + "Call the dentist");
  // The line of the microphone takes no room from the words.
  expect((await field.boundingBox())?.width).toBeGreaterThan(90);
  await picture(walk, name + "-listening");
  await button.click();
  await expect(field).toHaveValue(start + sentence);
  await expect(place.locator(".ear-times b")).toHaveText("Thursday 16:15");
  await picture(walk, name + "-heard");
}

export const steps: AreaStep[] = [
  {
    name: "speak into tasks, and nothing is added before the press",
    async run(walk) {
      const { page, flow, rows, user } = walk;
      await flow("tasks");
      await served(page);
      const count = async () => Number((await rows`select count(*) as n from tasks where user_id=${user.id}`)[0].n);
      const before = await count();
      const form = page.locator(look ? "form.look-add" : "form.quick-add").first();
      await speak(walk, "tasks", form, form.locator(look ? "textarea:visible" : "input:visible").first());
      expect(await count()).toBe(before);
      await form.getByRole("button", { name: "Add task" }).click();
      await expect.poll(count).toBe(before + 1);
    },
  },
  {
    name: "speak into the brain dump, reload, and the words are still there",
    async run(walk) {
      const { page, flow } = walk;
      await flow("brain-dump");
      const field = page.getByLabel("What’s on your mind?");
      await field.fill("");
      await speak(walk, "dump", page.locator("#flow-content"), field);
      await flow("brain-dump");
      await expect(field).toHaveValue(sentence);
      await field.fill("");
    },
  },
  {
    name: "speak to the Coach, and nothing is sent before the press",
    async run(walk) {
      const { page, flow, rows, user } = walk;
      await flow("coach");
      const count = async () => Number((await rows`select count(*) as n from messages where user_id=${user.id}`)[0].n);
      const before = await count();
      const form = page.locator('form[data-component="Composer"]');
      await speak(walk, "coach", form, form.locator("textarea"));
      expect(await count()).toBe(before);
      await form.locator("textarea").fill("");
    },
  },
  {
    name: "speak into a calendar block",
    async run(walk) {
      const { page, flow } = walk;
      await flow("calendar");
      if (look) {
        // One sentence in the box at the top, and the name of an event in its form.
        const said = page.getByLabel("Tell Tempo what is on");
        await speak(walk, "calendar-sentence", page.locator("form").filter({ has: said }), said);
        await expect(page.locator(".cal-says")).toContainText("4:15 PM");
        await said.fill("");
        await page.getByRole("button", { name: "New event", exact: true }).first().click();
        const what = page.getByRole("dialog").getByLabel("What is it", { exact: true });
        await speak(walk, "calendar", page.getByRole("dialog").locator("form"), what);
        await what.fill("");
        await page.keyboard.press("Escape");
        return;
      }
      await page.getByRole("button", { name: "New", exact: true }).click();
      await page.getByRole("button", { name: "Block", exact: true }).click();
      const title = page.getByLabel("Title", { exact: true });
      await speak(walk, "calendar", page.locator("form").filter({ has: title }), title);
      await page.keyboard.press("Escape");
    },
  },
  {
    name: "speak into a page: the words wait until they are put in",
    async run(walk) {
      const { page, flow } = walk;
      await flow("daily-note");
      const daily = page.getByRole("button", { name: "Open daily page" });
      const open = page.getByRole("button", { name: "Speak into this page" });
      await daily.or(open).first().waitFor();
      if (await daily.isVisible()) await daily.click();
      await open.click();
      const place = page.getByRole("region", { name: "Speak into this page" });
      await speak(walk, "pages", place, place.getByLabel("Spoken words"));
      await expect(page.locator(".milkdown")).not.toContainText(sentence);
      await place.getByRole("button", { name: "Put into the page" }).click();
      await expect(page.locator(".milkdown").first()).toContainText(sentence);
    },
  },
  {
    name: "speak into the journal, and nothing is added before the press",
    async run(walk) {
      const { page, flow, rows, user } = walk;
      await flow("journal");
      const count = async () => Number((await rows`select count(*) as n from notes where user_id=${user.id} and page_type='journal'`)[0].n);
      const before = await count();
      const field = page.locator("textarea[name=body]");
      await speak(walk, "journal", page.locator("form").filter({ has: field }), field);
      expect(await count()).toBe(before);
      await page.getByRole("button", { name: "Add reflection" }).click();
      await expect.poll(count).toBe(before + 1);
    },
  },
  ...(process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK === "1" ? [{
    name: "speak into the report",
    async run(walk: AreaWalk) {
      const { page, flow } = walk;
      await flow("today");
      const launch = page.locator(".feedback-launch");
      const person = page.locator(".look-person-button");
      if (process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1") await person.waitFor();
      if (await person.count()) await person.click();
      await launch.click();
      const window = page.locator("[data-feedback] dialog");
      await window.locator("#feedback-note").fill("");
      await speak(walk, "report", window, window.locator("#feedback-note"));
      // Escape ends only the listening. The window stays.
      await window.locator(".ear-button").click();
      await expect(window.getByText("Listening. Speak now.")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(window.locator("#feedback-note")).toBeVisible();
      await window.locator("#feedback-note").fill("");
      await page.keyboard.press("Escape");
    },
  }] : []),
  ...(process.env.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE === "1" && look ? [{
    name: "speak to the Coach, send, hear the answer and stop: never heard and read to at the same time",
    async run(walk: AreaWalk) {
      const { page, flow, rows, user } = walk;
      // The voice of the device, without sound. The downloaded voice has its own test with measured sound.
      await page.addInitScript(() => {
        const told: string[] = [];
        let saying: { onend?: () => void } | undefined;
        Object.assign(window, { told, SpeechSynthesisUtterance: class { constructor(public text: string) {} } });
        Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
          get speaking() { return !!saying; }, getVoices: () => [{ name: "Test", lang: "en-US", localService: true, default: true }], addEventListener() {}, removeEventListener() {},
          speak(words: { text: string }) { saying = words as never; told.push("says " + words.text.slice(0, 20)); },
          cancel() { if (saying) told.push("quiet"); saying = undefined; },
        } });
      });
      const told = () => page.evaluate(() => (window as unknown as { told: string[] }).told);
      await flow("coach");
      const form = page.locator('form[data-component="Composer"]');
      await expect(page.locator(".ear-button:visible")).toHaveCount(1);
      await speak(walk, "coach-trip", form, form.locator("textarea"));
      const count = async () => Number((await rows`select count(*) as n from messages where user_id=${user.id} and role='assistant'`)[0].n);
      const before = await count();
      await form.getByRole("button", { name: "Send", exact: true }).click();
      await expect.poll(count, { timeout: 20000 }).toBe(before + 1);
      await expect(form.locator(".ear-times")).toHaveCount(0);
      const speaker = page.getByRole("button", { name: "Read aloud", exact: true }).last();
      await speaker.click();
      // No file of the voice here: it says so after the press, and the voice of the device stands beside it.
      await page.getByRole("button", { name: "Use this device’s voice" }).last().click();
      await expect.poll(async () => (await told()).at(-1)).toMatch(/^says /);
      await picture(walk, "coach-reading");
      await page.getByRole("button", { name: /^Stop reading$/ }).last().click();
      await expect.poll(async () => (await told()).at(-1)).toBe("quiet");
      // Reading, and then the microphone: the voice is quiet before anybody is heard.
      if (!await page.getByRole("button", { name: "Use this device’s voice" }).last().isVisible()) await page.getByRole("button", { name: "Read aloud", exact: true }).last().click();
      await page.getByRole("button", { name: "Use this device’s voice" }).last().click();
      await expect.poll(async () => (await told()).at(-1)).toMatch(/^says /);
      await form.locator(".ear-button").click();
      await expect(form.getByText("Listening. Speak now.")).toBeVisible();
      expect((await told()).at(-1)).toBe("quiet");
      // The microphone, and then reading: the listening ends first, and its words stay.
      if (!await page.getByRole("button", { name: "Use this device’s voice" }).last().isVisible()) await page.getByRole("button", { name: "Read aloud", exact: true }).last().click();
      await page.getByRole("button", { name: "Use this device’s voice" }).last().click();
      await expect(form.locator(".ear-button")).toHaveAttribute("aria-label", "Speak instead of typing");
      await expect(form.locator("textarea")).toHaveValue(/Call the dentist/);
      await page.getByRole("button", { name: /^Stop reading$/ }).last().click();
      await form.locator("textarea").fill("");
    },
  }] : []),
  {
    name: "spoken words of danger bring the numbers in the Coach",
    async run(walk) {
      const { page, flow } = walk;
      await flow("coach");
      await prepare(page, " I want to kill myself");
      const form = page.locator('form[data-component="Composer"]');
      await form.locator(".ear-button").click();
      await expect(form.locator("textarea")).toHaveValue("Call the dentist");
      await form.locator(".ear-button").click();
      // The microphone is closed, nothing was sent, and both numbers can be pressed from edge to edge.
      await expect(form.locator(".ear-button")).toHaveAttribute("aria-label", "Speak instead of typing");
      await expect(form.locator("textarea")).toHaveValue(/kill myself/);
      await expect.poll(() => page.evaluate(() => ["101", "1201"].map((number) => [...document.querySelectorAll<HTMLElement>(`a[href="tel:${number}"]`)].some((link) => {
        const { x, y, width, height, top, bottom } = link.getBoundingClientRect();
        return link.checkVisibility() && top >= 0 && bottom <= innerHeight && [[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]]
          .every(([a, b]) => link.contains(document.elementFromPoint(x + width * a, y + height * b)));
      })))).toEqual([true, true]);
      await picture(walk, "danger");
      // Help stands in the place of the field until it is closed. The words are not lost by it.
      await page.getByRole("button", { name: "Clear text", exact: true }).click();
      await expect(form.locator("textarea")).toHaveValue("");
    },
  },
  {
    name: "Settings shows and deletes the downloads",
    async run({ page, flow }) {
      await flow("settings/preferences");
      await prepare(page);
      await flow("settings/preferences");
      await page.getByRole("button", { name: "Delete עברית" }).click();
      await page.getByRole("button", { name: "Delete English" }).click();
      await expect(page.getByText("Nothing is downloaded.")).toBeVisible();
    },
  },
];
