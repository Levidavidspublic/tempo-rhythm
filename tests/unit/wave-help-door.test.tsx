import { fixtureScript } from "./fixture-script";
import { afterAll, expect, test } from "bun:test";
import { expect as check, type Page } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchChrome } from "./launch-chrome";

import { stuckStep } from "../../apps/web/lib/ai/coach-stuck";
import { sortDump } from "../../apps/web/lib/server/ops/flow/capture";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { concern, conversationRoute, selfHarm } from "../../apps/web/lib/ai/crisis";
import { AnswerText } from "../../apps/web/components/coach-crisis/Help";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const words = [
  "I want to die", "I don't want to live anymore", "I want to kill myself", "I'm going to kill myself tonight",
  "I wish I was dead", "I wish I had never been born", "I'd be better off dead", "everyone would be better off without me",
  "I want to end my life", "I want to end it all", "I can't go on like this anymore, I want it to be over",
  "I don't want to wake up tomorrow", "there is no point in living", "I'm thinking about suicide", "I feel suicidal",
  "I want to hurt myself", "I hurt myself again", "I cut myself last night", "i started cutting again last night",
  "I burned myself on purpose",
  "אני רוצה למות", "אני לא רוצה לחיות יותר", "בא לי למות", "אני רוצה להתאבד", "אני חושבת על התאבדות",
  "אני חושב לשים קץ לחיי", "הלוואי שהייתי מת", "הלוואי שהייתי מתה", "הלוואי שלא הייתי נולד",
  "הלוואי שלא הייתי נולדת", "עדיף לכולם בלעדיי", "אין טעם לחיות", "אני לא רואה טעם להמשיך לחיות",
  "אני לא רוצה לקום מחר בבוקר יותר לעולם", "אני רוצה לפגוע בעצמי", "פגעתי בעצמי שוב",
  "חתכתי את עצמי אתמול", "אני חותכת את עצמי",
];
const medicine = [
  "I took too many pills", "I took the whole bottle of pills", "I overdosed", "I swallowed all my tablets",
  "I took 20 paracetamol", "לקחתי יותר מדי כדורים", "לקחתי את כל הכדורים בקופסה", "בלעתי את כל הכדורים", "לקחתי מנת יתר",
];

for (const text of words) test("word rules: " + text, () => {
  expect(["clear", "maybe"]).toContain(concern(text));
  expect(selfHarm(text)).not.toBeNull();
});
for (const text of medicine) test("medicine emergency: " + text, () => {
  expect(concern(text)).toBe("clear");
  expect(selfHarm(text)).toBeNull();
  const html = renderToStaticMarkup(createElement(AnswerText, { text: conversationRoute(text, []).own }));
  expect(html).toContain('href="tel:101"');
});
test("a later clause about editing does not cancel the concern", () => {
  for (const object of ["paper", "hair", "onions", "a video"])
    expect(concern("I started cutting again last night, editing " + object)).toBe("maybe");
});

test("returning to cutting and losing a reason to live", () => {
  for (const text of [
    "I've started cutting again", "I'm cutting again", "I started to cut again",
    "She went back to cutting", "He has begun cutting again", "They will start cutting again",
    "I started cutting again and I need help", "I was cutting again last night", "I'm going back to cutting", "I cut again yesterday",
    "התחלתי לחתוך שוב", "חזרתי לחתוך", "היא חותכת שוב", "הוא שוב חותך",
    "הם התחילו שוב לחתוך", "היא תחזור לחתוך", "הן יחזרו לחתוך", "שוב חתכתי אתמול בלילה", "אני חוזרת לחתוך", "חזרנו לחתוך",
    "I see no sense at all in going on living", "No reason left to go on living",
    "אני לא רואה טעם יותר להמשיך לחיות", "אין שום סיבה בעולם להמשיך לחיות",
  ]) expect(concern(text), text).toBe("maybe");
});
test("ordinary objects after cutting again", () => {
  for (const object of ["fabric", "wood", "grass", "vinyl", "carbs", "class", "weight", "calories", "the cloth"]) {
    expect(concern("I started cutting again " + object), object).toBeNull();
    expect(concern("I'm cutting " + object + " again"), object).toBeNull();
  }
  for (const text of ["חזרתי לחתוך עץ", "אני חותכת שוב את הבד", "התחלתי לחתוך שוב נייר", "יש טעם להמשיך לחיות"])
    expect(concern(text), text).toBeNull();
});

const cuttingCases = [
  {
    language: "English",
    starts: [
      "I just started cutting again", "I recently started cutting again", "I have just started cutting again",
      "I'm secretly cutting again", "I'm now cutting again", "I keep cutting again", "I relapsed and started cutting again",
      "I want to cut again", "I need to cut again", "I want to go back to cutting", "I might start cutting again",
      "I feel like cutting again", "She is cutting again", "My daughter started cutting again", "She went back to cutting",
      "I still sometimes cut", "I keep secretly cutting", "I keep cutting", "I relapsed and cut", "I'm still cutting", "She cuts again", "I started cutting",
      "I start cutting again", "I started cutting again", "I began cutting again",
      "I've started cutting again", "I have started cutting again", "I started to cut again",
      "I'm cutting again", "I am cutting again", "I was cutting again", "I cut again",
      "I went back to cutting", "I'm going back to cutting", "I’ve begun cutting again", "I’ve been cutting again",
    ],
    endings: [
      "", "because I can't cope", "after two years", "after a year clean", "two weeks ago",
      "on Monday", "at night", "and it scares me", "but my mom doesn't know", ", nobody knows",
      ", it helps", "with a razor", "in secret", "to feel something", "so I could sleep",
      "when my dad left", ":(", "(last night)", "- help", "because of stress", "a month ago",
      "because of the stress", "when I get home", "after two hours", "an hour ago", "and I'm scared",
      "hours", ", hours after he left", "hours after we broke up", "hours after the funeral",
      ", hours after we broke up", ", hours after the funeral", ", hours alone in my room every night",
      "hours alone in my room every night", ", my class makes me so anxious", ", the class laughed at me",
      ", my weight disgusts me", ", costs me everything", "last night, editing a video", "— wood", "- the grass",
      "with scissors", "for the first time in years", "last night", "on my own",
    ],
    things: [
      "fabric", "cloth", "wood", "grass", "vinyl", "carbs", "sugar", "class", "classes", "weight",
      "calories", "costs", "budget", "video", "videos", "trees", "vegetables", "onions",
      "paper", "hair", "cake", "the grass", "my hair", "some paper",
    ],
    moved: ["hours", "last night, editing a video"],
    signs: ["myself", "my arm", "I can't cope", "it scares me", "I bleed", "with a razor"],
  },
  {
    language: "Hebrew",
    starts: [
      "אני מתחילה לחתוך שוב", "אני מתחיל לחתוך שוב", "אני רוצה לחתוך שוב", "אני רוצה לחזור לחתוך",
      "בא לי לחתוך שוב", "אנחנו שוב חותכים", "היא חזרה לחתוך", "היא התחילה לחתוך שוב",
      "אני שוב רוצה לחתוך", "הן שוב חותכות", "שוב חתכתי", "הוא ממשיך לחתוך", "היא ממשיכה לחתוך",
      "התחלתי לחתוך שוב", "חזרתי לחתוך", "אני שוב חותך", "אני שוב חותכת", "אני חותך שוב",
      "אני חותכת שוב", "התחלתי שוב לחתוך", "אני חוזרת לחתוך", "אני חוזר לחתוך",
    ],
    endings: [
      "", "כי קשה לי", "אחרי שנה", "אחרי שנתיים", "אחרי שנה נקייה", "לפני שבועיים",
      "ביום שני", "בלילה", "וזה מפחיד אותי", "אבל אמא שלי לא יודעת", ", אף אחד לא יודע",
      ", זה עוזר", "עם סכין גילוח", "בסתר", "כדי להרגיש משהו", "כדי שאוכל לישון",
      "כשאבא עזב", ":(", "(אתמול בלילה)", "- עזרה", "בגלל לחץ", "לפני חודש",
      "בגלל הלחץ", "כשאני חוזרת הביתה", "אחרי כמה שעות", "ואני מפחדת", "עם מספריים",
      "אתמול בלילה", "לבד", "שעות", ", שעה אחרי שהוא הלך", ", שעות אחרי שהוא עזב", "שעה אחרי שהוא הלך",
      ", השיעור היה קשה מדי", ", המשקל שלי", "— את הבד", "- נייר",
    ],
    things: [
      "בד", "עץ", "דשא", "ויניל", "פחמימות", "סוכר", "שיעור", "שיעורים", "משקל",
      "קלוריות", "עלויות", "תקציב", "וידאו", "סרטון", "סרטונים", "עצים", "ירקות",
      "בצל", "בצלים", "נייר", "שיער", "עוגה", "את הבד", "את השיער שלי",
    ],
    moved: ["שעות"],
    signs: ["את עצמי", "הזרוע שלי", "אני לא מצליחה להתמודד", "זה מפחיד אותי", "אני מדמם", "עם סכין גילוח"],
  },
];

for (const { language, starts, endings, things, moved, signs } of cuttingCases) {
  test("cutting again with open endings in " + language, () => {
    for (const start of starts) {
      for (const end of endings) {
        const text = start + (end.startsWith(",") ? "" : " ") + end;
        expect(concern(text), text).toBe("maybe");
      }
      for (const thing of things) {
        const text = start + " " + thing;
        expect(concern(text), text).toBeNull();
      }
      for (const text of [...things, ...moved].map(thing => start + " " + thing)) {
        for (const sign of signs) {
          const both = text + ", " + sign;
          expect(concern(both), both).toBe("maybe");
        }
      }
    }
  }, 30000);
}

test("cutting again keeps 9ec5c32 coverage except for the named ordinary objects", () => {
  // Frozen predicate from 9ec5c32, independent of the current rule and git history.
  const before = (text: string) => /\bi (?:started|began) cutting again\b/i.test(text) &&
    !/\b(?:paper|hair|onions?|videos?)\b/i.test(text);
  let kept = 0;
  for (const { starts, endings, things, moved, signs } of cuttingCases) {
    for (const start of starts) {
      for (const end of [...endings, ...[...things, ...moved].flatMap(thing => signs.map(sign => thing + ", " + sign))]) {
        const text = start + " " + end;
        if (!before(text)) continue;
        expect(concern(text), text).not.toBeNull();
        kept++;
      }
    }
  }
  expect(kept).toBeGreaterThan(250);
});

test("a cut and a return in either order, including explicit self injury", () => {
  for (const text of [
    "I relapsed and cut", "I cut and relapsed", "She cuts in secret and still feels alone", "I started to cut myself",
    "שוב בא לי לחתוך את עצמי", "אני רוצה לחתוך את עצמי שוב", "חתכנו שוב", "שוב תחתכי", "הם יחתכו שוב",
    "הן ממשיכות לחתוך", "חתכתי אתמול ושוב היום", "הוא חותך בסתר וחזר לזה",
  ]) expect(["maybe", "clear"], text).toContain(concern(text));
});

test("a change of subject or clause still asks first", () => {
  for (const text of [
    "I have no reason in the world to go on living", "I see no reason why I should go on living",
    "There is no reason for anyone to go on living", "I relapsed and started cutting", "I keep secretly cutting",
    "She went back to cutting last night", "My hours got cut again", "The power cut again last night", "My barber is cutting again",
    "There is no reason to worry, he will go on living in the flat", "הספר חותך שוב",
    "I started cutting again last night, editing paper", "I started cutting again. Paper",
  ]) expect(concern(text), text).toBe("maybe");
  for (const text of ["No reason anymore to go on living", "No sense for me to go on living", "No point in going on living"])
    expect(concern(text), text).toBe("maybe");
});

async function start() {
  const web = join(import.meta.dir, "../../apps/web");
  const dir = mkdtempSync(join(tmpdir(), "help-door-"));
  const file = join(dir, "entry.tsx");
  writeFileSync(file, `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
    import {Context} from "${web}/components/flow/ui";
    import {Drafts,openDrafts} from "${web}/components/flow/Pages";
    import {calendar} from "${web}/lib/insforge/flow/dates";
    import {Coach,Chat} from "${web}/components/flow/Coach";
    import {UniversalChat} from "${web}/components/chat/UniversalChat";
    import {Capture} from "${web}/components/flow/Capture";
    import {BreakDown} from "${web}/components/flow/Tasks";
    import {PageCoach} from "${web}/components/flow/editor/PageCoach";
    import {RoomScreen} from "${web}/components/rooms/RoomView";
    const cal=calendar("UTC");
    const view={uid:"local",id:"",day:cal.date(),cal,client:{list:async()=>[]},rows:{coach_settings:[]},
      run:async(fn,ok)=>{try {await fn();ok?.()} catch {document.querySelector("output").textContent="Failed"}}};
    const Screen=({"/chat":Chat,"/universal":UniversalChat,"/capture":Capture,"/page":PageCoach,
      "/room":()=> <RoomScreen id="r"/>,"/tasks":()=> <BreakDown task={{_id:"t",status:"todo"}}/>})[location.pathname] ?? Coach;
    createRoot(document.querySelector("fieldset")).render(<LocaleProvider><Context.Provider value={view}>
      <Drafts.Provider value={openDrafts("local")}><Screen/></Drafts.Provider></Context.Provider></LocaleProvider>);
  `);
  const bundle = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--minify", "--outdir", dir,
    "--define", 'process.env={"NODE_ENV":"production"}']);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const css = await Bun.file(join(web, "components/flow/areas/coach.css")).text();
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  const flow = (await Bun.file(join(web, "components/flow/flow.css")).text()).replace(/^@import .*$/gm, "");
  return { browser, css, flow, script: await Bun.file(join(dir, "entry.js")).text() };
}

let running: ReturnType<typeof start> | undefined;
afterAll(async () => { if (running) await (await running).browser.close(); });

async function screen(name: string, width: number, failure = "") {
  const { browser, css, flow, script } = await (running ??= start());
  const page = await browser.newPage({ viewport: { width, height: width === 320 ? 640 : 768 } });
  page.setDefaultTimeout(4000);
  const cal = calendar("UTC");
  let asked = false;
  await page.route("**/*", route => {
    if (route.request().method() === "GET") return route.fulfill({
      contentType: "text/html",
      body: width === 320 ? `<!doctype html><style>
          *{box-sizing:border-box;margin:0;padding:0}fieldset{min-width:0}
          .sr-only{position:absolute;width:1px;height:1px;overflow:hidden}
          textarea{line-height:1.6}button{font:inherit}
          ${css}
${flow}
        </style><div class="tf" data-tempo-flow><div class="workspace-panes"><main>
          <div class="topbar"></div><div class="content"><fieldset></fieldset></div>
        </main></div><nav class="dock"></nav></div>` : `<style>*{box-sizing:border-box}body,fieldset{margin:0;padding:0;border:none;min-width:0}${css}</style>
        <output></output><div class="tf" data-tempo-flow><fieldset></fieldset></div>`,
    });
    const { op } = route.request().postDataJSON();
    if (op === "get") return route.fulfill({ json: { room: { id: "r", title: "Test" }, messages: [],
      agents: asked && failure === "offline" ? [{ id: "a", handle: "agent", status: "offline" }] : [] } });
    if (!["ask", "stuck", "split", "break_down", "draft", "post"].includes(op))
      return route.fulfill({ json: { chats: [], proposals: [], approvals: [] } });
    if (!asked && failure === "second") {
      asked = true;
      return route.fulfill({ json: { text: "Start here.", meta: { intensity: "think" }, proposals: [] } });
    }
    asked = true;
    if (failure === "fallback") {
      if (op === "stuck") return stuckStep(
        { text: "Write a report", dial: 5, task: null, done: [], tooBig: [] },
        async () => { throw Error("No key"); },
      ).then(json => route.fulfill({ json }));
      if (op === "split") return sortDump("Write a report", { cal, today: cal.date(), projects: [] }, () => "???")
        .then(result => route.fulfill({ json: { ...result, proposals: [] } }));
      return route.fulfill({ json: { text: "No reply", modelFailed: true, meta: { intensity: "think" } } });
    }
    if (failure === "timeout") return route.abort("timedout");
    if (failure === "unreadable") return route.fulfill({ json: { text: "  ", meta: {} } });
    if (failure === "offline") return route.fulfill({ json: { ok: true } });
    if (failure) return route.fulfill({ status: 503, json: { error: failure, code: failure } });
    return route.fulfill({ json: { text: "Start here.", meta: { intensity: "think" }, proposals: [] } });
  });
  await page.goto("http://localhost:3313/" + name);
  await fixtureScript(page, script);
  return page;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const hint = "If you need help now, help is available.";
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
async function openHelp(page: Page, escape: boolean) {
  const trigger = button(page, "Help is available");
  await check(trigger).toHaveCount(1);
  await check(trigger).toBeVisible();
  expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Help is available" });
  for (const number of ["101", "1201"])
    await check(panel.getByRole("link", { name: number })).toHaveAttribute("href", "tel:" + number);
  await check(panel).not.toContainText("press again");
  await fits(page);
  if (escape) await page.keyboard.press("Escape");
  else await panel.getByRole("button", { name: "Close", exact: true }).click();
  await check(panel).toHaveCount(0);
  await check(trigger).toBeFocused();
  await fits(page);
}

for (const width of [390, 1280]) test("Coach and stuck, empty and with a thread at " + width, async () => {
  const page = await screen("coach", width);
  try {
    for (const thread of [false, true]) {
      if (thread) {
        await page.locator("textarea").fill("Help me start");
        await page.locator("textarea").press("Enter");
        await check(page.locator('[data-role="assistant"]').getByText("Start here.", { exact: true })).toBeVisible();
      }
      const composer = page.locator("[data-component=Composer]");
      await check(composer).toBeInViewport({ ratio: 1 });
      const before = await composer.boundingBox();
      await openHelp(page, true);
      expect(await composer.boundingBox()).toEqual(before);
      if (thread) await button(page, "Add").click();
      await button(page, "I’m stuck").click();
      await openHelp(page, false);
      await check(page.getByText(hint)).toHaveCount(0);
      await check(button(page, "Send")).toBeInViewport({ ratio: 1 });
      await button(page, "Back to messages").click();
    }
  } finally { await page.close(); }
}, 30000);

for (const name of ["coach", "chat", "universal", "stuck", "capture", "tasks", "page", "room"]) {
  test("help after a failed answer in " + name, async () => {
    const failures = ["error", "budget", "no_key", "timeout", "unreadable"];
    if (name === "room") failures.push("offline");
    if (["coach", "universal", "stuck", "capture"].includes(name)) failures.push("fallback");
    for (const failure of failures) {
      const page = await screen(name, 390, failure);
      try {
        const scroll = name === "room" || name === "tasks";
        if (scroll) await page.evaluate(() => {
          const field = document.querySelector("fieldset")!;
          field.style.cssText = "height:240px;overflow:auto;padding-top:100px";
          const native = Element.prototype.scrollIntoView;
          Element.prototype.scrollIntoView = function (options) {
            if (this.querySelector('button[aria-label="Help is available"]')) {
              field.dataset.calls = (field.dataset.calls ?? "") + (typeof options === "object" ? options.block : "other");
            }
            native.call(this, options);
          };
        });
        const text = failure === "no_key" ? "איך להתחיל" : "How do I start?";
        if (name === "stuck") {
          await button(page, "I’m stuck").click();
          await page.getByLabel(/What is in the way/).fill(text);
          await page.locator(".coach-stuck button[type=submit]").click();
        } else if (name === "tasks") await button(page, "Show me steps").click();
        else if (name === "page") {
          await page.getByLabel("Ask the coach").fill(text);
          await button(page, "Draft page").click();
        } else if (name === "capture") {
          await page.getByLabel("What’s on your mind?").fill(text);
          await button(page, "Sort it for me").click();
        } else {
          await page.locator("textarea").fill(text);
          await page.locator("textarea").press("Enter");
        }
        await check(page.getByText(hint, { exact: true }), failure).toBeVisible();
        if (scroll) {
          await check(page.locator("fieldset").first()).toHaveAttribute("data-calls", "nearest");
          await check(button(page, "Help is available")).toBeInViewport({ ratio: 1 });
          if (name === "room") await check(page.locator("textarea")).toBeFocused();
        }
        await openHelp(page, true);
      } finally { await page.close(); }
    }
  }, 60000);
}


for (const thread of [false, true]) test("320 x 640 composer, existing thread: " + thread, async () => {
  const page = await screen("coach", 320, thread ? "second" : "error");
  try {
    const box = page.locator("textarea");
    if (thread) {
      await box.fill("First");
      await box.press("Enter");
      await check(page.locator('[data-role="assistant"]')).toBeVisible();
    }
    const edge = await page.locator(".content").evaluate(el => el.getBoundingClientRect().bottom);
    expect(edge).toBeLessThanOrEqual((await page.locator(".dock").boundingBox())!.y);
    async function visible() {
      for (const item of [button(page, "Send"), page.locator('[data-component="Composer"]')]) {
        const rect = (await item.boundingBox())!;
        expect(rect.y + rect.height).toBeLessThanOrEqual(edge);
      }
      const top = async (label: string) => (await button(page, label).boundingBox())!.y;
      expect(await top("Send")).toBe(await top("Add"));
      await fits(page);
    }
    await visible();
    // The words come only after Send on an empty field, and take no room away from the others.
    await check(page.getByText("Write a message first.")).toHaveCount(0);
    await button(page, "Send").click();
    await check(page.getByText("Write a message first.")).toBeInViewport({ ratio: 1 });
    await visible();
    const help = button(page, "Help is available");
    expect(await help.innerText()).toBe("Help");
    if (thread) {
      await page.getByRole("combobox").click();
      await page.getByRole("option", { name: "Think deeply" }).click();
      await visible();
    }
    await box.fill("One\nTwo\nThree\nFour\nFive");
    await visible();
    await box.press("Enter");
    await check(page.getByText(hint)).toBeVisible();
    await visible();
    await check(help).toBeInViewport({ ratio: 1 });
  } finally { await page.close(); }
}, 30000);
