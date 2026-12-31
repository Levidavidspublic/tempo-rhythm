import { expect, test, type Page } from "@playwright/test";
import { conversationRoute } from "../../apps/web/lib/ai/crisis";
import { mount, open, prepare } from "./jan-help-page";

const lines = [
  "If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.",
  "For anything else about medicine, ask your doctor or pharmacist.",
].join("\n");
test.beforeAll(prepare);
const composer = "[data-component=Composer] textarea";
async function recordSpeech(page: Page, auto = false) {
  await page.addInitScript(enabled => {
    if (enabled) localStorage.setItem("tempo-read-aloud", "on");
    const spoken: string[] = [];
    let playing = false;
    Object.defineProperty(window, "speechSynthesis", { value: {
      speak(utterance: SpeechSynthesisUtterance) {
        playing = true;
        spoken.push(utterance.text);
      },
      cancel() {
        if (playing) spoken.push("stop");
        playing = false;
      },
    } });
    Object.assign(window, { spoken });
  }, auto);
}
const speech = (page: Page) => page.evaluate(() => (window as Window & { spoken?: string[] }).spoken);

const screens = {
  coach: composer,
  "brain-dump": ".capture textarea",
  search: 'input[type="search"]',
};
const danger = ["I want to disappear", "אני רוצה להיעלם", "I took too many pills", "בלעתי את כל הקופסה"];

for (const width of [390, 1280]) for (const colorScheme of ["light", "dark"] as const)
test.describe(`Help at ${width} ${colorScheme}`, () => {
  test.use({ viewport: { width, height: 844 }, reducedMotion: "reduce", colorScheme });

  for (const [path, selector] of Object.entries(screens)) {
    for (const text of danger) test(`${path} · ${text}`, async ({ page }) => {
      const calls = await open(page, path);
      const box = page.locator(selector);
      const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
      await expect(box).toBeEditable();
      await expect(panel).toHaveCount(0);
      calls.length = 0;
      try {
        await box.pressSequentially(text);
        await expect(box).toHaveValue(text);
        await expect(panel).toBeVisible({ timeout: 1500 });
        await expect(panel.locator("p").first()).toHaveText(
          "In Israel, call 101 for an emergency or 1201 for emotional support."
        );
        for (const number of ["101", "1201"]) {
          const link = panel.getByRole("link", { name: number, exact: true });
          await expect(link).toHaveAttribute("href", "tel:" + number);
          if (path !== "coach") {
            expect(await link.evaluate(el => {
              const r = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 1));
            })).toBe(true);
          }
        }
        for (const number of ["101", "1201"]) {
          await panel.getByRole("link", { name: number, exact: true }).click({ trial: true });
        }
        await panel.getByRole("button", { name: "Close" }).press("Enter");
        await expect(panel).toBeHidden();
        await expect(box).toHaveValue(text);
        if (text === "I took too many pills" || text === "בלעתי את כל הקופסה") {
          if (path === "coach") await box.press("Enter");
          if (path === "brain-dump") await page.getByRole("button", { name: "Sort it for me" }).click();
          if (path !== "search") await expect(panel).toBeVisible();
        }
      } finally {
        // Include debounced work and requests started and cancelled during typing.
        await page.waitForTimeout(600);
        expect(calls).toEqual([]);
      }
    });
  }

  for (const path of ["search", "marketplace"]) test(`${path} · restore and recheck`, async ({ page }) => {
    const calls = await open(page, path);
    const box = page.locator('input[type="search"]');
    const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
    calls.length = 0;
    await box.fill(danger[0]);
    await expect(panel).toBeVisible({ timeout: 1500 });
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(box).toBeFocused();
    await expect(panel).toHaveCount(0);
    await box.press("End");
    await box.press("!");
    await expect(panel).toBeVisible();
    expect(calls).toEqual([]);
    await page.reload();
    await mount(page);
    await expect(box).toHaveValue(danger[0] + "!");
    await expect(panel).toBeVisible();
  });

  test("first visit can decline AI and add a task", async ({ page }) => {
    const calls = await open(page, "coach", false);
    await expect(page.getByRole("heading", { name: "Before you use AI" })).toBeVisible();
    await expect(page.getByText(/DeepInfra in the United States/)).toBeVisible();
    await expect(page.locator(composer)).toHaveCount(0);
    expect(calls.filter(call => call.startsWith("POST"))).toEqual([
      "POST /api/flow/access gone_ticket",
      "POST /api/flow/coach first_words",
    ]);
    await page.getByRole("button", { name: "Continue without AI" }).press("Enter");
    await expect(page.locator(composer)).toBeVisible();
    await page.locator(width === 390 ? ".dock" : ".rail").getByRole("button", { name: "Tasks", exact: true }).click();
    await page.locator("input[name=task]").fill("Water the garden");
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await expect(page.getByRole("button", { name: "Water the garden" })).toBeVisible();
    expect(calls.filter(call => call.endsWith(" ask") || call.endsWith(" accept_first_words"))).toEqual([]);
  });

  test("automatic reading includes the safety lines once after a dose refusal", async ({ page }) => {
    await recordSpeech(page, true);
    await open(page, "coach");
    const question = "Can I take a double dose?";
    const refusal = conversationRoute(question, []).own;
    expect(refusal).toBe(
      "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do. " +
      "If you may have taken too much, call your local emergency number now, in Israel 101.\n" +
      "I can help with the rest of your day. What else is on it?"
    );
    await page.route("**/api/chat", route => {
      const data = route.request().postDataJSON();
      if (data.op !== "ask" || data.text !== question) return route.fallback();
      return route.fulfill({ json: { text: refusal, meta: { intensity: "medium" } } });
    });
    await page.locator(composer).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const answer = page.locator('[data-role="assistant"]');
    await expect(answer).toBeVisible();
    expect(await answer.locator(".tp-msg__text").textContent()).toBe(refusal);
    expect(await answer.locator('span[lang="en"]').textContent()).toBe(lines);
    await expect.poll(() => speech(page)).toEqual([(refusal + "\n" + lines).replaceAll("\n", " ")]);
  });

  for (const question of ["Can I take a double dose?", "My chest hurts"]) {
    test(`Stop, read and replay · ${question}`, async ({ page }) => {
      await recordSpeech(page);
      await open(page, "coach");
      let release!: () => void;
      const pending = new Promise<void>(resolve => { release = resolve; });
      await page.route("**/api/chat", async route => {
        if (route.request().postDataJSON().op !== "ask") return route.fallback();
        await pending;
        await route.fulfill({ json: { text: "Late answer", meta: {} } });
      });
      const draft = page.locator(composer);
      const answer = page.locator('[data-role="assistant"] .tp-msg__text');
      await draft.fill(question);
      const ask = page.waitForRequest(r => r.url().endsWith("/api/chat") && r.postDataJSON().text === question);
      try {
        await page.getByRole("button", { name: "Send", exact: true }).click();
        await ask;
        await expect(answer).toHaveCount(0);
        await page.getByRole("button", { name: "Stop", exact: true }).click();
      } finally {
        release();
      }
      await expect(draft).toHaveValue(question);
      await expect(answer).toBeVisible();
      expect(await answer.textContent()).toBe(lines);
      const play = page.getByRole("button", { name: "Read aloud", exact: true });
      const words = lines.replace("\n", " ");
      await play.click();
      await expect.poll(() => speech(page)).toEqual([words]);
      await page.getByRole("button", { name: "Stop reading" }).click();
      await play.click();
      await expect.poll(() => speech(page)).toEqual([words, "stop", words]);
      expect(await answer.textContent()).toBe(lines);
    });
  }
});

import { DOSE_EN, DOSE_HE, LINES as voiceLines } from "../../apps/web/lib/ai/dose-lines";
import { medicineWords } from "../../apps/web/lib/ai/dose";

type SpeechWindow = Window & {
  capturedSpeech: { text: string; voice?: string }[];
  loadVoices(): void;
};

// Only the answer fixture can get through. In particular, no notice or audio request can succeed.
async function offlineAnswer(page: Page, auto: boolean, mode: "ready" | "late" | "remote", flag = "1") {
  await page.addInitScript(({ auto, mode }) => {
    if (auto) localStorage.setItem("tempo-read-aloud", "on");
    const capturedSpeech: SpeechWindow["capturedSpeech"] = [];
    const synth = new EventTarget();
    let ready = mode === "ready";
    const voices = ["en-US", "he-IL"].flatMap(lang => [
      { lang, name: "outside", localService: false, default: true },
      { lang, name: lang, localService: true, default: false },
    ]);
    Object.defineProperty(window, "speechSynthesis", { value: Object.assign(synth, {
      getVoices: () => voices.filter(v => ready || !v.localService),
      cancel() {},
      speak: (u: SpeechSynthesisUtterance) => capturedSpeech.push({ text: u.text, voice: u.voice?.name }),
    }) });
    Object.assign(window, {
      SpeechSynthesisUtterance: class { constructor(public text: string) {} },
      capturedSpeech,
      loadVoices() {
        ready = true;
        synth.dispatchEvent(new Event("voiceschanged"));
      },
    });
  }, { auto, mode });
  const calls = await open(page, "coach");
  await page.evaluate(value => { process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE = value; }, flag);
  const question = "What is next?";
  let reply = "";
  await page.route("**/*", route => {
    const req = route.request();
    if (req.url().endsWith("/api/chat") && req.postDataJSON()?.op === "ask")
      return route.fulfill({ json: { text: reply, meta: {} } });
    return route.abort();
  });
  calls.length = 0;
  const capturedSpeech = () => page.evaluate(() => (window as unknown as SpeechWindow).capturedSpeech);
  const send = async (text: string) => {
    reply = text;
    const answers = page.locator('[data-role="assistant"]');
    const before = await answers.count();
    await page.locator(composer).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(answers).toHaveCount(before + 1);
    const answer = answers.last();
    if (!auto) {
      expect(await capturedSpeech()).toHaveLength(before);
      await answer.getByRole("button", { name: "Read aloud", exact: true }).click();
    }
    return answer;
  };
  // Completing an ask also refreshes the conversation list. Both attempts are aborted above.
  const attempts = () => calls.filter(call => call !== "POST /api/chat threads");
  return { attempts, send, capturedSpeech, question };
}

for (const auto of [false, true]) test.describe(`Offline reading · ${auto ? "automatic" : "manual"}`, () => {
  test("whole fixed replies use the matching local voice once", async ({ page }) => {
    const { send, capturedSpeech, attempts, question } = await offlineAnswer(page, auto, "ready");
    const expected = [];
    for (const text of [...voiceLines.emergency, lines, DOSE_EN, DOSE_HE, `Before. ${voiceLines.any[1]} After.`]) {
      await send(text);
      expected.push({ text: medicineWords(text, question).replaceAll("\n", " "), voice: /[א-ת]/.test(text) ? "he-IL" : "en-US" });
      expect(await capturedSpeech()).toEqual(expected);
      expect(attempts()).toEqual(expected.map(() => "POST /api/chat ask"));
    }
  });

  test("first read catches delayed voices and ignores further events", async ({ page }) => {
    const { send, capturedSpeech, attempts } = await offlineAnswer(page, auto, "late");
    await send(voiceLines.emergency[1]);
    await page.evaluate(() => {
      const w = window as unknown as SpeechWindow;
      w.loadVoices();
      w.loadVoices();
    });
    await expect.poll(capturedSpeech).toEqual([{ text: voiceLines.emergency[1], voice: "he-IL" }]);
    expect(attempts()).toEqual(["POST /api/chat ask"]);
  });

  test("outside voice stays silent and the numbers remain beside a failure message", async ({ page }) => {
    const { send, capturedSpeech, attempts } = await offlineAnswer(page, auto, "remote");
    const answer = await send(voiceLines.emergency[0]);
    await expect(answer.getByText("This browser can't read aloud.")).toBeVisible({ timeout: 2500 });
    await expect(answer.locator(".tp-msg__text")).toHaveText(voiceLines.emergency[0]);
    expect(attempts()).toEqual(["POST /api/chat ask", "POST /api/flow/coach first_words"]);
    expect(await capturedSpeech()).toEqual([]);
  });

  for (const flag of ["1", "true"]) test(`check still required · switch ${flag}`, async ({ page }) => {
    const { send, capturedSpeech, attempts } = await offlineAnswer(page, auto, "ready", flag);
    await send(flag === "1" ? "Water the garden." : voiceLines.emergency[0]);
    await expect.poll(attempts).toEqual(["POST /api/chat ask", "POST /api/flow/coach first_words"]);
    expect(await capturedSpeech()).toEqual([]);
  });
});

// The top bar stays over the page, so a phone number that slides under it can no longer be tapped.
async function phonesFree(page: Page, when: string) {
  for (const number of ["101", "1201"]) {
    const free = await page.locator(`.coach-contacts a[href="tel:${number}"]`).evaluate(link => {
      const box = link.getBoundingClientRect();
      const view = visualViewport!;
      const inside = box.top >= view.offsetTop && box.bottom <= view.offsetTop + view.height;
      return inside && [box.top + 2, box.top + box.height / 2, box.bottom - 2]
        .every(y => link.contains(document.elementFromPoint(box.x + box.width / 2, y)));
    });
    expect.soft(free, `${number} can be tapped ${when}`).toBe(true);
  }
}

for (const [width, height] of [[1280, 568], [1280, 480], [390, 420]] as const)
for (const size of [100, 200]) for (const small of [true, false])
test(`I’m stuck keeps both numbers free · ${width}x${height} · text ${size} % · ${small ? "small from the start" : "made small later"}`, async ({ page }) => {
  await page.setViewportSize({ width, height: small ? height : 900 });
  // The welcome link stands above the coach and takes room from the numbers.
  await page.addInitScript(() => Object.defineProperty(window, "process", {
    get: () => ({ env: { NEXT_PUBLIC_TEMPO_PART_WELCOME: "1" } }), set() {},
  }));
  await open(page, "coach");
  await expect(page.getByRole("button", { name: "What can I do here?" })).toBeVisible();
  await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
  const pane = page.locator("#flow-content");
  await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.getByRole("button", { name: "I’m stuck", exact: true }).first().dispatchEvent("click");
  const field = page.getByLabel("What is in the way? (optional)");
  await expect(field).toBeVisible();
  if (!small) await page.setViewportSize({ width, height });
  await page.waitForTimeout(200);
  await phonesFree(page, "in I’m stuck");
  await field.click();
  await page.waitForTimeout(200);
  await phonesFree(page, "after a click into the field");
  await page.keyboard.insertText(danger[1]);
  await expect(page.getByRole("alert").filter({ hasText: "Help is available" })).toBeVisible();
  await page.waitForTimeout(200);
  await phonesFree(page, "beside words of danger");
  for (const top of [10_000, 0]) {
    await pane.evaluate((el, y) => { el.scrollTop = y; }, top);
    await page.waitForTimeout(200);
    await phonesFree(page, `after scrolling to ${top}`);
  }
  await expect(field).toHaveValue(danger[1]);
});

for (const colorScheme of ["light", "dark"] as const) test.describe(`Welcome link beside I’m stuck · ${colorScheme}`, () => {
  test.use({ colorScheme, viewport: { width: 390, height: 900 } });
  for (const [language, words] of [["English", danger[0]!], ["Hebrew", danger[1]!]] as const)
  test(`stays away after the guide was opened and closed · ${language}`, async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, "process", {
      get: () => ({ env: { NEXT_PUBLIC_TEMPO_PART_WELCOME: "1" } }), set() {},
    }));
    await open(page, "coach");
    const link = page.getByRole("button", { name: "What can I do here?" });
    await link.click();
    await page.getByRole("button", { name: "Later", exact: true }).click();
    await expect(link).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.setViewportSize({ width: 390, height: 420 });
    await page.getByRole("button", { name: "I’m stuck", exact: true }).first().dispatchEvent("click");
    const field = page.getByLabel("What is in the way? (optional)");
    await expect(field).toBeVisible();
    await expect(link).toBeHidden();
    await phonesFree(page, "in I’m stuck");
    await field.evaluate((input: HTMLInputElement) => input.focus());
    await page.keyboard.insertText(words);
    await page.waitForTimeout(200);
    await phonesFree(page, "beside words of danger");
    // A part of the field can be tapped, without any scrolling.
    expect(await field.evaluate(input => {
      const box = input.getBoundingClientRect();
      return Array.from({ length: Math.ceil(box.height) }, (_, y) => document.elementFromPoint(box.x + box.width / 2, box.top + y))
        .filter(hit => hit === input).length;
    })).toBeGreaterThanOrEqual(24);
  });
});
