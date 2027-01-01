import { expect, type Locator } from "@playwright/test";
import { packs, voiceFile } from "../../apps/web/lib/ear/packs";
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
      const form = page.locator("form.quick-add").first();
      await speak(walk, "tasks", form, form.locator("input:visible").first());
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
      const field = page.getByLabel("Reflection", { exact: true });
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
      for (const number of ["101", "1201"]) await expect(page.locator(`a[href="tel:${number}"]`).first()).toBeVisible();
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
