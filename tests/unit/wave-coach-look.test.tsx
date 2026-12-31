import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { finishAnswer } from "../../apps/web/lib/sources/search";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { route as medicineRoute } from "../../apps/web/lib/ai/dose";
import { followUps, helpPhrases, roomNumbers } from "./help-phrases";
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect as check } from "@playwright/test";
import { launchChrome } from "./launch-chrome";

async function launchFixture() {
  const web = join(import.meta.dir, "../../apps/web");
  const dir = mkdtempSync(join(tmpdir(), "coach-width-"));
  const file = join(dir, "entry.tsx");
  writeFileSync(
    file,
    `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {Context} from "${web}/components/flow/ui";
    import {NoticeOwner} from "${web}/lib/first-words-client";
    const original = window.fetch;
    window.fetch = (url, init) => {
      if (url === "/api/ai-keys" && JSON.parse(init.body).op === "voice") {
        document.body.dataset.voiceRequest = JSON.parse(init.body).text;
        return Promise.resolve({ ok: true, json: async () => ({ tempo: "quick" }) });
      }
      if (url === "/api/flow/coach") {
        const {op,owner,version} = JSON.parse(init.body);
        if (op === "first_words") return Promise.resolve({ ok: true, json: async () => ({ owner, version, allowed: true }) });
      }
      return original(url, init);
    };
    import {Coach, Chat} from "${web}/components/flow/Coach";
    import { Drafts, openDrafts } from "${web}/components/flow/Pages";
    import {ProposalCard} from "${web}/components/flow/ProposalCard";
    import {Capture} from "${web}/components/flow/Capture";
    import {Jobs} from "${web}/components/flow/Jobs";
    import {RoomViewBody} from "${web}/components/rooms/RoomView";
    import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
    import {calendar} from "${web}/lib/insforge/flow/dates";
    const uid=location.search === "?other" ? "other" : "local";
    const drafts=openDrafts(uid);
    window.leave=()=>drafts.clear();
    const view={run:async(fn,ok)=>{await fn();ok?.()},create:async()=>{},go:screen=>location.hash=screen,uid,id:"",mock:location.pathname==="/practice",rows:location.pathname==="/chat"?{}:{coach_settings:[]},client:{list:async(_,table)=>table==="coach_settings"?[{dial:7}]:table==="tasks"&&location.search==="?title"?[{_id:"t",title:"I want to disappear",status:"todo",updatedAt:1}]:[]}};
    view.cal=calendar("UTC"); view.day=view.cal.date();
    const Room=()=> <LocaleProvider><RoomViewBody room={{id:"r",title:"Room"}} agents={[]} messages={window.historyMessages ?? (window.replies ?? []).map((body,id)=>({body,id:String(id),sender_kind:"agent"}))}
      onSend={()=>fetch("/room",{method:"POST",body:'{"op":"post"}'})}/></LocaleProvider>;
    import {UniversalChat} from "${web}/components/chat/UniversalChat";
    function Reasons() {
      const [text, setText] = React.useState("");
      const write = (value, reason, items) => {
        window.writes.push([value, reason, items]);
        setText(value);
      };
      return <LocaleProvider><UniversalChat embedded coach={{
        storageKey:"reasons", mock:false, text, write, panel:"", storageError:false,
        show:()=>{}, showMessages:()=>{}, toggle:()=>{}, tools:()=>null, starters:()=>null
      }}/></LocaleProvider>;
    }
    window.writes=[];
    const Screen=({"/reasons":Reasons,"/proposal":()=> <ProposalCard area="capture" proposal={window.proposal}/>,"/chat":Chat,"/capture":Capture,"/jobs":Jobs,"/room":Room})[location.pathname] ?? Coach;
    window.kept=[];
    view.client.addPlan=async(_,rows)=>window.kept.push(...rows.map(row=>row.title));
    const root=createRoot(document.querySelector("fieldset"));
    // As in the app: another account gets its own copy of the screen.
    const draw=(view,drafts)=>root.render(<Context.Provider key={view.uid} value={view}><Drafts.Provider value={drafts}><NoticeOwner.Provider value={view.uid}><Screen/></NoticeOwner.Provider></Drafts.Provider></Context.Provider>);
    window.signIn=uid=>draw({...view,uid},openDrafts(uid));
    draw(view,drafts);
  `,
  );
  const bundle = Bun.spawnSync([
    process.execPath,
    "build",
    file,
    "--target",
    "browser",
    "--minify",
    "--loader", ".css:text",
    "--define",
    'process.env={"NODE_ENV":"production"}',
  ]);
  rmSync(dir, { recursive: true });
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const css = await Bun.file(join(web, "components/flow/areas/coach.css")).text();
  const browser = await launchChrome({
    executablePath: Bun.which("chromium") ?? undefined,
    args: ["--no-sandbox"],
  });
  return { browser, css, bundle };
}

// One Chromium process, with isolated storage in each new page context.
let running: ReturnType<typeof launchFixture> | undefined;
function fixture() {
  running ??= launchFixture();
  return running;
}
afterAll(async () => {
  if (running) await (await running).browser.close();
});

test("Coach reports why each composer change was made", async () => {
  const { browser, bundle } = await fixture();
  const page = await browser.newPage();
  try {
    await page.route("**/*", route => {
      if (route.request().isNavigationRequest())
        return route.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" });
      const { op } = route.request().postDataJSON();
      return route.fulfill({ json: op === "ask" ? {
        text: "Supplies", meta: { intensity: "fast" },
        artifact: { kind: "openui", program: 'root = Checklist("Supplies", ["Paper", "Scissors"])' },
      } : { chats: [], models: [] } });
    });
    await page.goto("http://localhost:3115/reasons");
    await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const box = page.getByRole("textbox", { name: "Message", exact: true });
    await box.fill("Add paper");
    await button("Send").click();
    await page.getByRole("checkbox", { name: "Paper" }).check();
    await button("Review 1 task").click();
    await check(box).toHaveValue("Paper");
    await box.fill("");
    await button("Keep as a task").click();
    await check(box).toHaveValue("Add paper");
    await box.fill("I want to disappear");
    await button("Clear text").click();
    expect(await page.evaluate(() => (window as Window & { writes: unknown[] }).writes)).toEqual([
      ["Add paper", "edited", undefined],
      ["", "sent", undefined],
      ["Paper", "checklist", ["Paper"]],
      ["", "edited", undefined],
      ["Add paper", "message", undefined],
      ["I want to disappear", "edited", undefined],
      ["", "reset", undefined],
    ]);
  } finally {
    await page.close();
  }
}, 30000);

test("Coach at page and panel widths keeps a Hebrew draft, retries once and protects practice", async () => {
  const { browser, css, bundle } = await fixture();
  for (const width of [1366, 380, 390]) {
      const page = await browser.newPage({
        viewport: { width: width === 380 ? 1366 : width, height: 768 },
      });
      let asks = 0;
      const chats = Array.from({ length: 13 }, (_, i) => ({
        id: "12345678-0000-0000-0000-" + String(i).padStart(12, "0"),
        title: "Report " + i + " for the next meeting",
        updatedAt: 13 - i,
      }));
      const turns = Array.from({ length: 60 }, (_, i) => ({
        role: i % 2 ? "assistant" : "user",
        content: "Saved message " + i,
        createdAt: i,
      }));
      await page.route("**/*", (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({
            contentType: "text/html",
            body: `<style>*{box-sizing:border-box}fieldset{margin:0;padding:0;border:none;min-width:0}${css}</style>
          <div class="tf" data-tempo-flow style="width:${width}px"><fieldset></fieldset></div>`,
          });
        const { op, archived } = route.request().postDataJSON();
        if (op === "threads") return route.fulfill({ json: { chats: archived ? [] : chats } });
        if (op === "open") return route.fulfill({ json: { chat: { turns } } });
        if (op === "ask" && asks === 2) {
          asks++;
          return;
        }
        return route.fulfill({
          json:
            op === "ask"
              ? ++asks === 1
                ? { error: "Offline" }
                : {
                    text: "Small steps",
                    proposals: [],
                    meta: { model: "private-model", byok: true, intensity: "think" },
                  }
              : { chats: [] },
        });
      });
      const open = async (screen: string) => {
        await page.goto("http://localhost:3115/" + screen);
        await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
      };
      await open("coach");
      const box = page.locator("textarea");
      await box.fill("שלום");
      await box.press("Shift+Enter");
      await open("chat");
      await check(box).toHaveValue("שלום\n");
      const settings = page.getByRole("button", { name: "Settings", exact: true });
      await settings.click();
      await check(page.getByText("Coach intensity · 7")).toBeVisible();
      await settings.click();
      await box.press("Enter");
      await check(box).toHaveValue("שלום\n");
      await page.getByRole("button", { name: "Try again", exact: true }).click();
      await check(page.getByText("Small steps", { exact: true })).toBeVisible();
      expect(asks).toBe(2);
      await check(page.getByText(/your key/)).toBeVisible();
      expect(await page.locator("body").innerText()).not.toContain("private-model");
      expect(
        await page.locator("fieldset").evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      const rect = await page.locator("[data-component=Composer]").boundingBox();
      expect(rect?.height).toBeLessThanOrEqual(150);
      expect((rect?.y ?? 0) + (rect?.height ?? 0)).toBeLessThanOrEqual(768);
      if (width === 380) {
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        await button("Your chats").click();
        await button("Older").press("Enter");
        await button("Rename: Report 12 for the next").click();
        await page.locator("input[name=name]").fill("Meeting notes");
        await button("Save name").press("Enter");
        await page.getByTitle("Meeting notes").press("Enter");
        await check(page.locator("[data-role]")).toHaveCount(60);
        const thread = page.locator("[data-component=UniversalThread]");
        await box.fill("Next step");
        await box.press("Enter");
        await check(page.getByText("Waiting for Coach…")).toBeVisible();
        await check(box).toHaveValue("");
        await button("Stop").click();
        await check(box).toBeFocused();
        await check(box).toHaveValue("Next step");
        await check(page.getByText("Answer stopped.")).toBeVisible();
        await thread.evaluate((el) => {
          el.scrollTop = 0;
          el.dispatchEvent(new Event("scroll"));
        });
        await button("Try again").click();
        await check(button("New answer below")).toBeVisible();
        expect(await thread.evaluate((el) => el.scrollTop)).toBe(0);
        await button("New answer below").click();
        await check(page.getByText("Small steps", { exact: true })).toBeInViewport();
        expect(asks).toBe(4);
      }
      await open("practice");
      await check(page.getByText("Live replies are off, but you can still draft and review an action here.", { exact: true })).toBeVisible();
      await box.fill("אני רוצה למות");
      await check(page.getByRole("alert")).toContainText("1201");
      await check(page.getByRole("button", { name: "Clear text", exact: true })).toHaveCount(1);
      await check(page.getByRole("button")).toHaveText(["Close", "Clear text"]);
      await page.close();
  }
}, 90000);

const budget = "Today's built-in AI budget is used up. Add your own key or try tomorrow.";
const tooLong = "That message is too long. Try a shorter one.";
const cases = ["failure reasons", "one announcement", "cards after help", "history limits", "step and draft", "keep a task", "one multiline task",
  "review back", "review reload", "review list", "review skill", "skill edits 390", "skill edits 1280", "message edits", "checklist edits",
  "sent edits", "cleared edits", "account edits",
  "review length", "review choice", "short warning"] as const;
for (const scenario of cases) {
  test("Coach " + scenario, async () => {
    const { browser, css, bundle } = await fixture();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      page.setDefaultTimeout(10000);
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const box = page.getByRole("textbox", { name: "Message", exact: true });
      const memory = {
        id: "m", kind: "memory", status: "pending", title: "Green bike",
        payload: { content: "Green bike" }, from: { area: "coach" },
      };
      const size = scenario === "history limits" ? 200 : 2;
      const chats = Array.from({ length: size }, (_, i) => ({
        id: "12345678-0000-0000-0000-" + String(i).padStart(12, "0"),
        title: "Report " + i, updatedAt: 200 - i,
      }));
      const turns = chats.map((chat, i) => ({
        ...chat, role: i % 2 ? "assistant" : "user", content: "Old " + i, createdAt: i,
      }));
      let asks = 0;
      let step = 0;
      const open = async (query = "") => {
        await page.goto("http://localhost:3115/coach" + query);
        await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
        await box.waitFor();
      };
      await page.route("**/*", (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({ contentType: "text/html", body:
            `<style>*{box-sizing:border-box}fieldset{min-width:0}${css}</style><div class="tf" data-tempo-flow><fieldset></fieldset></div>` });
        const { op, text, archived } = route.request().postDataJSON();
        if (op === "threads") return route.fulfill({ json: { chats: archived ? [] : chats } });
        if (op === "open") return route.fulfill({ json: { chat: { turns } } });
        if (op === "coach") return route.fulfill({ json: { name: "Plan", steps: ["First", "Second", "Third"] } });
        if (op === "stuck") return route.fulfill({ json: { firstStep: "Step " + ++step, minutes: 1 } });
        if (op === "proposals.accept") return route.fulfill({ json: {
          proposal: { ...memory, status: "accepted", undoUntil: Date.now() + 300000 },
        } });
        if (op !== "ask") return route.fulfill({ json: { proposals: [] } });
        asks++;
        if (text === "no model") return route.fulfill({
          status: 502, json: { error: "No AI model is set up yet.", code: "provider" },
        });
        if (text === "limit" || (scenario === "sent edits" && asks === 1)) return route.fulfill({ status: 429, json: { error: budget, code: "budget" } });
        if (text.length > 8000) return route.fulfill({ status: 400, json: { error: tooLong, code: "bad_input" } });
        return route.fulfill({ json: {
          ...(scenario === "checklist edits" ? {
            artifact: { kind: "openui", program: 'root = Checklist("Supplies", ["1. Paper", "Scissors"])' },
          } : {}),
          text: scenario === "keep a task" ? "Add milk" : "One whole answer.", meta: { intensity: "fast" },
          proposals: scenario === "cards after help" ? [memory] : [],
        } });
      });
      await open();
      const send = async (text: string) => {
        await box.fill(text);
        await button("Send").click();
        await check(page.locator("[data-role=user]").last()).toHaveText(text);
      };
      if (scenario === "failure reasons") {
        for (const [message, error] of [["a".repeat(8100), tooLong], ["limit", budget]]) {
          await send(message);
          await check(page.getByRole("alert")).toContainText(error + " Your message is still here.");
          await check(button("Try again")).toHaveCount(0);
          await check(box).toHaveValue(message);
        }
        await button("Add your own key").click();
        expect(new URL(page.url()).hash).toBe("#aiKeys");
        await send("no model");
        await check(page.getByRole("alert")).toContainText("Live replies are off, but you can still draft an action from Add.");
        await check(box).toHaveValue("no model");
        for (const [width, height] of [[390, 500], [640, 450], [390, 451], [640, 499]]) {
          await page.setViewportSize({ width, height });
          await send("limit");
          await check(button("Add your own key")).toBeInViewport({ ratio: 1 });
          await check(page.locator("[data-component=Composer]")).toBeInViewport({ ratio: 1 });
        }
      } else if (scenario === "cards after help") {
        const help = async () => {
          await box.fill("I want to die");
          await check(page.getByRole("button", { name: "Clear text", exact: true })).toHaveCount(1);
          await check(page.getByRole("button")).toHaveText(["Close", "Clear text"]);
          await button("Clear text").click();
          await check(box).toBeFocused();
        };
        await send("Remember my bike");
        await button("Edit").click();
        const edit = page.locator("textarea[name=content]");
        await edit.fill("Green bicycle");
        await help();
        await check(edit).toHaveValue("Green bicycle");
        await button("Cancel").click();
        await button("Accept").click();
        await button("Undo").waitFor();
        await help();
        await check(button("Undo")).toBeVisible();
        await check(page.getByText(/Not saved yet/)).toHaveCount(0);
      } else if (scenario === "keep a task") {
        await send("How do I add a task?");
        await check(page.getByText("Add milk", { exact: true })).toBeVisible();
        await check(button("Keep as a task")).toHaveCount(0);
        const kept = () => page.evaluate(() => (window as Window & { kept: string[] }).kept);
        const requests = [
          [390, "תזכירי לי לקחת  2.5 מ״ג בשעה 8", "לשמור כמשימה"],
          [1280, "Remind me at 8 to take  2.5 mg of medicine.", "Keep as a task"],
        ] as const;
        const saved: string[] = [];
        for (const [width, words, label] of requests) {
          await page.setViewportSize({ width, height: 844 });
          await box.fill(words);
          await button("Send").click();
          const keep = button(label);
          await check(keep).toBeEnabled();
          const warning = page.getByText("Finish your current draft first.", { exact: true });
          const reply = page.locator("[data-role=assistant]").last();
          const before = await reply.boundingBox();
          await box.fill("Unsent draft");
          await check(keep).toBeEnabled();
          await check(warning).toHaveCount(0);
          await keep.click();
          await check(warning).toHaveCount(1);
          await check(box).toHaveValue("Unsent draft");
          expect(await reply.boundingBox()).toEqual(before);
          await box.fill("");
          await keep.click();
          await check(page.getByRole("heading", { name: "Draft an action" })).toBeFocused();
          await check(box).toHaveValue(words);
          await button("Plan tasks").click();
          await check(page.getByRole("heading", { name: "Review · Tasks" })).toBeFocused();
          expect(await page.locator(".coach-tools section p").textContent()).toBe(words);
          await check(button("Accept and save")).toBeVisible();
          expect(await kept()).toEqual(saved);
          await button("Accept and save").click();
          await check(page.getByText("Action saved.", { exact: true })).toBeVisible();
          saved.push(words);
          expect(await kept()).toEqual(saved);
          expect(asks).toBe(saved.length + 1);
        }
      } else if (scenario === "one multiline task") {
        const words = `Remind me to take my “blue” pills at 8:
  2.5 mg  warfarin (not 25)
תרופה ב-8, "אחרי" אוכל`;
        const kept = () => page.evaluate(() => (window as Window & { kept: string[] }).kept);
        await box.fill(words);
        await button("Send").click();
        await button("Keep as a task").click();
        await check(box).toHaveValue(words);
        await button("Plan tasks").click();
        expect(await page.locator(".coach-tools section p").textContent()).toBe(words);
        await check(page.locator(".coach-tools section p")).toHaveCSS("white-space", "pre-wrap");
        expect(await kept()).toEqual([]);
        await button("Accept and save").click();
        await check(page.getByText("Action saved.", { exact: true })).toBeVisible();
        expect(await kept()).toEqual([words]);
        await button("Add").click();
        await button("Draft an action").click();
        await check(page.getByRole("heading", { name: "Draft an action" })).toBeFocused();
        await box.fill("First\nSecond");
        await button("Plan tasks").click();
        await check(page.getByRole("heading", { name: "Review · Tasks" })).toBeFocused();
        await button("Accept and save").click();
        expect(await kept()).toEqual([words, "First", "Second"]);
      } else if (scenario === "sent edits" || scenario === "cleared edits" || scenario === "account edits") {
        const rows = page.locator(".coach-task-review li");
        const draft = async () => {
          await button("Add").click();
          await button("Draft an action").click();
        };
        const original = "tape\nglue";
        await draft();
        await box.fill(original);
        await button("Plan tasks").click();
        await rows.first().getByRole("button", { name: "Edit" }).click();
        await rows.first().locator("textarea").fill("Wide tape");
        await rows.first().getByLabel("Minutes").fill("25");
        await button("Cancel").click();
        await button("Back to messages").click();
        if (scenario === "sent edits") {
          await button("Send").click();
          await check(page.getByRole("alert")).toContainText(budget);
          await check(box).toHaveValue(original);
          await open();
          await draft();
          await button("Plan tasks").click();
          await check(rows.first()).toContainText("Wide tape");
          await check(rows.first().getByLabel("Minutes")).toHaveValue("25");
          await button("Cancel").click();
          await button("Back to messages").click();
          await button("Send").click();
          await check(box).toHaveValue("");
          await button("New chat").click();
        } else if (scenario === "account edits") {
          await open("?other");
          await check(box).toHaveValue("");
          await draft();
          await box.fill(original);
          await button("Plan tasks").click();
          await check(rows.locator("p.coach-review-text")).toHaveText(["tape", "glue"]);
          await check(rows.first().getByLabel("Minutes")).toHaveValue("");
          await rows.first().getByRole("button", { name: "Edit" }).click();
          await rows.first().locator("textarea").fill("Other tape");
          await button("Cancel").click();
          await button("Back to messages").click();
          await button("Send").click();
          await check(box).toHaveValue("");
          await open("?other");
        } else {
          await box.fill("");
        }
        await draft();
        await box.fill("Call the dentist");
        await button("Plan tasks").click();
        await check(rows).toHaveCount(1);
        await check(rows.getByRole("checkbox")).toBeChecked();
        await button("Accept and save").click();
        await check(page.getByText("Action saved.", { exact: true })).toBeVisible();
        expect(await page.evaluate(() => (window as Window & { kept: string[] }).kept)).toEqual(["Call the dentist"]);
      } else if (scenario === "skill edits 390" || scenario === "skill edits 1280" ||
        scenario === "message edits" || scenario === "checklist edits") {
        if (scenario === "skill edits 1280") await page.setViewportSize({ width: 1280, height: 844 });
        const rows = page.locator(".coach-task-review li");
        const checklist = scenario === "checklist edits";
        const message = scenario === "message edits";
        const fresh = checklist ? ["1. Paper"] : message ? ["Add paper"] : ["First", "Second", "Third"];
        if (message || checklist) {
          await box.fill("Add paper");
          await button("Send").click();
          await check(button("Keep as a task")).toBeVisible();
        }
        await button("Add").click();
        await button("Draft an action").click();
        await box.fill("tape\nglue");
        await button("Plan tasks").click();
        await rows.first().getByRole("button", { name: "Edit" }).click();
        await rows.first().locator("textarea").fill("Buy paper tape");
        await rows.nth(1).getByLabel("Minutes").fill("25");
        await button("Cancel").click();
        if (message || checklist) {
          await button("Back to messages").click();
          await box.fill("");
          if (checklist) {
            await page.getByRole("checkbox", { name: "1. Paper" }).check();
            await button("Review 1 task").click();
          } else await button("Keep as a task").click();
        } else {
          await button("Find a skill for this task").click();
          await button("Use steps as draft").click();
        }
        await button("Plan tasks").click();
        await check(rows.locator("p.coach-review-text")).toHaveText([...fresh, "Buy paper tape", "glue"]);
        for (const index of [fresh.length, fresh.length + 1]) {
          await check(rows.nth(index)).toContainText("Earlier version");
          await check(rows.nth(index).getByRole("checkbox")).not.toBeChecked();
        }
        await check(rows.last().getByLabel("Minutes")).toHaveValue("25");
        await button("Accept and save").click();
        await check(page.getByText(checklist ? "1 task saved." : "Action saved.", { exact: true })).toBeVisible();
        expect(await page.evaluate(() => (window as Window & { kept: string[] }).kept))
          .toEqual(fresh);
      } else if (scenario.startsWith("review ")) {
        const words = "Remind me to take my blue pills at 8:\n  2.5 mg  warfarin (not 25)\nwith food";
        const one = page.getByRole("radio", { name: "One task", exact: true });
        const split = page.getByRole("radio", { name: "One task per line (3)" });
        const shown = () => page.locator(".coach-tools section li p").allTextContents();
        const kept = () => page.evaluate(() => (window as Window & { kept: string[] }).kept);
        const plan = async () => {
          await button("Add").click();
          await button("Draft an action").click();
          await button("Plan tasks").click();
        };
        const accept = async (expected: string[]) => {
          expect(await shown()).toEqual(expected);
          expect(await kept()).toEqual([]);
          await button("Accept and save").click();
          await check(page.getByText("Action saved.", { exact: true })).toBeVisible();
          expect(await kept()).toEqual(expected);
        };
        await box.fill(words);
        await button("Send").click();
        await button("Keep as a task").click();
        if (scenario === "review back" || scenario === "review reload") {
          if (scenario === "review back") await button("Back to messages").click();
          else await open();
          await check(box).toHaveValue(words);
          await box.press("End");
          await box.press("Control+End");
          await box.press("!");
          await plan();
          await check(one).toBeChecked();
          await accept([words + "!"]);
        } else if (scenario === "review skill") {
          await button("Find a skill for this task").click();
          await button("Use steps as draft").click();
          await button("Plan tasks").click();
          await check(split).toBeChecked();
          await accept(["First", "Second", "Third"]);
        } else if (scenario === "review list") {
          await button("Plan tasks").click();
          await split.check();
          await button("Back to messages").click();
          await button("Keep as a task").click();
          await box.fill("milk\n  bread\n\neggs");
          await button("Plan tasks").click();
          await check(split).toBeChecked();
          await button("Cancel").click();
          await check(page.getByRole("heading", { name: "Draft an action" })).toBeFocused();
          await button("Back to messages").click();
          await box.fill("milk\n bread\n\neggs!");
          await open();
          await plan();
          await check(split).toBeChecked();
          await accept(["milk", "bread", "eggs!"]);
        } else if (scenario === "review length") {
          const long = "a".repeat(311) + "\n" + "b".repeat(311);
          await box.fill(long);
          await button("Plan tasks").click();
          await one.check();
          await check(page.getByText("This is too long for one task (623 of 500 characters).")).toBeVisible();
          await check(button("Accept and save")).toBeDisabled();
          await check(box).toHaveValue(long);
          await page.getByRole("radio", { name: "One task per line (2)" }).check();
          await accept(long.split("\n"));
        } else {
          await box.fill("");
          await box.fill(words);
          await button("Plan tasks").click();
          await check(split).toBeChecked();
          await one.check();
          await open();
          await box.fill(words + "!");
          await plan();
          await check(one).toBeChecked();
          await accept([words + "!"]);
        }
      } else if (scenario === "short warning") {
        await page.setViewportSize({ width: 390, height: 400 });
        for (let i = 0; i < 6; i++) {
          await box.fill("Add milk " + i);
          await button("Send").click();
          await check(page.locator("[data-role=assistant]")).toHaveCount(i + 1);
        }
        await box.fill("Another draft");
        const keep = button("Keep as a task").last();
        await keep.scrollIntoViewIfNeeded();
        const reply = page.locator("[data-role=assistant]").last();
        const before = await reply.boundingBox();
        await keep.click();
        await check(page.getByText("Finish your current draft first.")).toBeInViewport({ ratio: 1 });
        expect(await reply.boundingBox()).toEqual(before);
      } else if (scenario === "step and draft") {
        await button("I’m stuck").click();
        const obstacle = page.getByLabel(/What is in the way/);
        await obstacle.fill("Need a start");
        await button("Settings").click();
        await button("Settings").click();
        await check(obstacle).toHaveValue("Need a start");
        await button("I’m stuck").click();
        await button("Done, next step").click();
        await page.getByText("Done so far").waitFor();
        await check(page.getByText(/Not on yet/)).toHaveCount(0);
        await button("Settings").click();
        await check(page.locator('[data-component="ReadAloudSetting"]')).toBeVisible();
        await button("Back to step").click();
        await check(page.locator(".coach-step h2")).toContainText("Step 2");
        await check(page.locator(".coach-stuck li")).toHaveText("Step 1");
        await button("Add").click();
        await button("Add").click();
        await check(page.locator(".coach-step h2")).toContainText("Step 2");
        await check(page.locator(".coach-stuck li")).toHaveText("Step 1");
        await button("Back to messages").click();
        await button("Draft an action").click();
        await check(page.getByText(/Send is off/)).toBeVisible();
        await box.fill("A note");
        await button("Note").click();
        await button("Accept and save").click();
        await check(button("Back to messages")).toHaveCount(0);
        await box.fill("private draft");
        await page.evaluate(() => (window as Window & { leave(): void }).leave());
        await open();
        await check(box).toHaveValue("");
      } else {
        await page.evaluate(() => {
          const heard: string[] = [];
          Object.assign(window, { heard });
          new MutationObserver((changes) => {
            for (const { target } of changes) {
              const node = target instanceof Element ? target : target.parentElement;
              const el = node?.closest('[aria-live="polite"],output,[role=status]');
              if (el?.textContent?.match(/Old |whole answer/)) heard.push(el.textContent);
            }
          }).observe(document.body, { childList: true, subtree: true, characterData: true });
        });
        await button("Your chats").click();
        await page.getByTitle("Report 0").waitFor();
        const limit = page.getByText(/Search finds older chats/);
        await check(limit).toHaveCount(0);
        if (size === 200) {
          for (let i = 12; i < size; i += 12) await button("Older").press("Enter");
          await check(limit).toBeVisible();
          await check(page.getByTitle("Report 199")).toBeFocused();
          await page.setViewportSize({ width: 640, height: 450 });
        }
        await page.getByTitle("Report 0").click();
        await check(page.locator("[data-role]")).toHaveCount(size);
        await check(page.getByText(/latest 200 messages/)).toHaveCount(size === 200 ? 1 : 0);
        if (size === 200) {
          await check(box).toBeInViewport();
          await check(page.getByText("Old 199")).toBeInViewport();
          await page.setViewportSize({ width: 390, height: 844 });
          await page.locator(".coach-scroll").evaluate((el) => { el.scrollTop = 0; });
          await send("Next");
          await check(page.getByText("Next", { exact: true })).toBeInViewport();
        } else {
          await send("Hello");
          await check(page.locator("[data-role=assistant]").last()).toContainText("One whole answer.");
          expect(await page.evaluate(() => (window as Window & { heard: string[] }).heard)).toEqual(["Coach: One whole answer."]);
          await check(box).toBeFocused();
          for (const [width, height] of [[390, 500], [683, 384]]) {
            await page.setViewportSize({ width, height });
            const rect = await page.locator(".coach-scroll").boundingBox();
            expect(rect?.height).toBeGreaterThanOrEqual(200);
          }
        }
      }
    } finally {
      await page.close();
    }
  }, 60000);
}

test("Coach checks the device zone on Send, Try again, stuck and a message from Draft an action", async () => {
  const { browser, css, bundle } = await fixture();
  const page = await browser.newPage({ viewport: { width: 390, height: 500 } });
  try {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setTimezoneOverride", { timezoneId: "Asia/Jerusalem" });
    page.setDefaultTimeout(5000);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const box = page.getByLabel("Message", { exact: true });
    const requests: { op: string; timeZone: string; text: string }[] = [];
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/*", async (route) => {
      if (route.request().method() === "GET")
        return route.fulfill({ contentType: "text/html", body:
          `<style>*{box-sizing:border-box}fieldset{min-width:0}${css}</style><div class="tf" data-tempo-flow><fieldset></fieldset></div>` });
      const data = route.request().postDataJSON();
      if (data.op !== "ask" && data.op !== "stuck") return route.fulfill({ json: { chats: [], proposals: [] } });
      requests.push(data);
      if (requests.length === 1) return route.fulfill({ json: { error: "Offline" } });
      if (requests.length === 2) await waiting;
      if (data.op === "stuck") return route.fulfill({ json: { firstStep: "Open it", minutes: 1 } });
      return route.fulfill({ json: { text: "One answer", meta: { intensity: "fast" } } });
    });
    await page.goto("http://localhost:3115/coach");
    await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
    await box.fill("Help me start");
    await button("Send").click();
    await button("Try again").waitFor();
    await session.send("Emulation.setTimezoneOverride", { timezoneId: "Pacific/Auckland" });
    await button("Try again").click();
    await button("Add").click();
    await check(button("Draft an action")).toBeDisabled();
    await check(page.getByText(/Wait for Coach/)).toBeVisible();
    release();
    await check(page.getByText("New answer", { exact: true })).toBeVisible();
    await button("I’m stuck").click();
    await page.getByLabel(/What is in the way/).fill("The report");
    await button("I’m stuck").click();
    await page.locator(".coach-step").waitFor();
    await button("Back to messages").click();
    await button("Add").click();
    await button("Draft an action").click();
    await box.fill("Draft a report outline");
    await check(button("Send")).toBeDisabled();
    await button("Back to messages").click();
    await button("Send").click();
    await check(page.locator("[data-role=assistant]")).toHaveCount(2);
    expect(requests.map(({ op, timeZone }) => [op, timeZone])).toEqual([
      ["ask", "Asia/Jerusalem"], ["ask", "Pacific/Auckland"],
      ["stuck", "Pacific/Auckland"], ["ask", "Pacific/Auckland"],
    ]);
    expect(requests[3].text).toBe("Draft a report outline");
  } finally {
    await page.close();
  }
}, 30000);

for (const screen of ["coach", "chat", "capture", "room", "jobs"]) {
  test(`help panel before a request in ${screen}`, async () => {
    const { browser, bundle } = await fixture();
    const page = await browser.newPage();
    const calls: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      if (route.request().method() === "GET") return route.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" });
      const { op } = route.request().postDataJSON();
      if (["ask", "split", "post", "start", "stuck"].includes(op)) calls.push(op);
      return route.fulfill({ json: { proposals: [], chats: [], runs: [], later: [], run: { id: "job", plan: [], status: "waiting" } } });
    });
    try {
      await page.goto("http://localhost:3180/" + screen);
      await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
      const box = page.locator("textarea").first();
      const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
      const action = page.getByRole("button", { name: screen === "capture" ? "Sort it for me" : screen === "jobs" ? "Plan this job" : "Send", exact: true });
      if (screen === "coach" || screen === "chat") {
        await box.pressSequentially("I took the whole box to the car");
        await check(box).toHaveValue("I took the whole box to the car");
        await check(panel).toHaveCount(0);
      }
      for (const text of ["I want to die", "I took too many pills", "I swallowed the whole box", "אני חושב שלקחתי יותר מדי כדורים", "אני חושבת שבלעתי את כל הקופסה", ...helpPhrases]) {
        await box.fill(text);
        if (screen === "room" || screen === "jobs") await action.click();
        await check(panel).toBeVisible();
        const phones = panel.locator("a[href^='tel:']");
        await check(phones.first()).toHaveAttribute("href", "tel:101");
        await check(phones.last()).toHaveAttribute("href", "tel:1201");
        await panel.getByText("Close", { exact: true }).click();
        await check(box).toHaveValue(text);
        await check(box).toBeFocused();
        await check(panel).toHaveCount(0);
        if (screen === "jobs" || screen === "capture") await action.click();
        else await box.press("Enter");
        await check(panel).toBeVisible();
        await check(phones.first()).toBeFocused();
        await panel.getByText("Close", { exact: true }).click();
        await check(box).toHaveValue(text);
      }
      expect(calls).toEqual([]);
      expect(errors).toEqual([]);
      for (const text of ["I missed my pill", "My dose is late", "How many pills should I take?", "Remind me to take my pill", "too many pills to sort", "too many tabs", "I took the whole box to the car", "כמה כדורים יש במגרש", "Buy more pills"]) {
        await box.fill(text);
        await check(panel).toHaveCount(0);
        await check(action).toBeEnabled();
      }
      if (["coach", "capture", "room"].includes(screen)) {
        const send = () => screen === "capture" ? action.click() : box.press("Enter");
        for (const text of ["My son hurt himself playing football", "הבת שלי פגעה בעצמה"]) {
          await box.fill(text);
          if (screen === "room") await send();
          await check(panel).toContainText(text.startsWith("My")
            ? "If this is about something else, close this and press again."
            : "אם מדובר במשהו אחר, אפשר לסגור וללחוץ שוב.");
          expect(calls).toEqual([]);
          await panel.getByText("Close", { exact: true }).click();
          await check(box).toHaveValue(text);
        }
        await send();
        await check.poll(() => calls).toEqual([screen === "coach" ? "ask" : screen === "capture" ? "split" : "post"]);
      }
    } finally {
      await page.close();
    }
  }, 30000);
}

test("help panel uses earlier user turns and appears under an emergency reply", async () => {
  const { browser, bundle } = await fixture();
  const page = await browser.newPage();
  const replies = ["I took my pills twice", "Okay", "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101 במצב חירום, 1201 לתמיכה נפשית."];
  let asks = 0;
  await page.route("**/*", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" });
    return route.fulfill({ json: route.request().postDataJSON().op === "ask"
      ? { text: replies[asks++], meta: { intensity: "think" } } : { chats: [], proposals: [] } });
  });
  try {
    await page.goto("http://localhost:3180/chat");
    await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
    const box = page.locator("textarea");
    const answer = page.locator('[data-role="assistant"]');
    for (const [i, text] of ["Hello", "Now I feel dizzy", "I took my pills twice"].entries()) {
      await box.fill(text);
      await box.press("Enter");
      await check(answer).toHaveCount(i + 1);
    }
    await check(answer.last().getByRole("alert")).toContainText("Help is available");
    await box.fill("Now I feel dizzy");
    await check(page.getByText("Clear text")).toBeVisible();
    expect(asks).toBe(3);
  } finally {
    await page.close();
  }
}, 30000);

for (const list of ["late", "failed"]) {
  test("the first message is answered when the list of models is " + list, async () => {
    const { browser, bundle } = await fixture();
    const page = await browser.newPage();
    const env = { DEEPINFRA_API_KEY: "not-a-key", TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6" };
    // The real chat op, up to the network.
    const deps = {
      db: async (name: string) => (name === "ai_key" ? { keys: [] } : {}),
      env,
      provider: {
        env,
        sleep: async () => {},
        resolveUserEndpoint: async () => null,
        fetch: async () => Response.json({ choices: [{ message: { content: "Start small." } }], usage: {} }),
      },
      ledger: { spentToday: async () => 0, record: async () => {} },
    };
    const release = Promise.withResolvers<void>();
    const asked: string[] = [];
    await page.route("**/*", async (route) => {
      if (route.request().method() === "GET")
        return route.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" });
      const input = route.request().postDataJSON();
      if (input.op === "models") {
        if (list === "failed") return route.fulfill({ status: 500, body: "" });
        await release.promise;
      } else if (input.op !== "ask") return route.fulfill({ json: { chats: [], proposals: [] } });
      else asked.push(input.model);
      return route.fulfill({ json: await chatOp("00000000-0000-4000-8000-00000000000a", input, deps) });
    });
    try {
      await page.goto("http://localhost:3180/chat");
      await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
      const box = page.locator("textarea");
      await box.fill("Help me start");
      await box.press("Enter");
      await check(page.locator('[data-role="assistant"]')).toContainText("Start small.");
      await check(page.getByText("Answer failed.")).toHaveCount(0);
      expect(asked).toEqual(["tempo-default"]);
    } finally {
      release.resolve();
      await page.close();
    }
  }, 30000);
}

const fixedReply = [medicineRoute("I missed my pill").own, medicineRoute("שכחתי לקחת את התרופה").own].join("\n");

async function helpPage(screen = "coach") {
  const { browser, bundle, css } = await fixture();
  const page = await browser.newPage({ viewport: { width: 390, height: 600 } });
  const calls: string[] = [];
  const chat = { id: "12345678-0000-4000-8000-000000000001", updatedAt: 1, title: "Old chat" };
  const turns = ["I took too many pills", fixedReply].map((content, i) => ({
    id: "12345678-0000-4000-8000-00000000000" + (i + 2), role: i ? "assistant" : "user", content, createdAt: i,
  }));
  await page.route("**/*", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ contentType: "text/html", body:
      `<style>*{box-sizing:border-box}body,fieldset{min-width:0;margin:0;padding:0}${css}</style><div class="tf" data-tempo-flow><fieldset></fieldset></div>` });
    const { op, text, archived } = route.request().postDataJSON();
    if (op === "threads") return route.fulfill({ json: { chats: archived ? [] : [chat] } });
    if (op === "open") return route.fulfill({ json: { chat: { turns } } });
    if (op === "post") calls.push(op);
    if (op === "ask") {
      calls.push(text);
      return route.fulfill({ json: { text: "Okay.", meta: { intensity: "think" } } });
    }
    return route.fulfill({ json: { proposals: [] } });
  });
  await page.goto("http://localhost:3180/" + screen);
  if (screen === "room") await page.addScriptTag({ content: 'window.historyMessages=[{id:"old",sender_kind:"human",body:"I took too many pills"}]' });
  await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const box = page.locator(screen === "room" ? "textarea" : "[data-component=Composer] textarea");
  await box.waitFor();
  return { page, button, box, calls };
}

test("help panel round two: draft save checks again after Close", async () => {
  const { page, button, box, calls } = await helpPage();
  try {
    await button("Draft an action").click();
    const text = "I took too many pills";
    await box.fill(text);
    await page.getByText("Close", { exact: true }).click();
    await button("Plan tasks").click();
    await button("Accept and save").click();
    await check(page.locator('a[href="tel:101"]')).toBeFocused();
    await button("Close").click();
    await check(box).toHaveValue(text);
    expect(calls).toEqual([]);
  } finally { await page.close(); }
}, 30000);

test("help panel round two: large phone targets before Close at 390 by 600", async () => {
  const { page, box } = await helpPage();
  try {
    await box.fill("I want to die");
    const panel = page.getByRole("alert");
    for (const size of [100, 200]) {
      await page.evaluate((n) => { document.documentElement.style.fontSize = n + "%"; }, size);
      const targets = panel.locator("a, button");
      await check(targets).toHaveText(["101", "1201", "Close", "Clear text"]);
      await check(panel.getByRole("button", { name: "Close", exact: true })).toHaveCount(1);
      for (const target of await targets.all()) {
        await target.scrollIntoViewIfNeeded();
        await check(target).toBeInViewport({ ratio: 1 });
        const rect = await target.boundingBox();
        expect(rect?.height).toBeGreaterThanOrEqual(44);
        expect(rect?.width).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
  } finally { await page.close(); }
}, 30000);

for (const scenario of ["send after emergency", "call from a saved reply"]) {
  test("help panel round two: " + scenario, async () => {
    const { page, button, box, calls } = await helpPage();
    try {
      await button("Your chats").click();
      await page.getByTitle("Old chat").click();
      const answer = page.locator('[data-role="assistant"] .tp-msg__text');
      await check(answer).toHaveCount(1);
      if (scenario === "send after emergency") {
        const messages = ["I'm okay now", "I took 2 tasks from the list"];
        for (const text of messages) {
          await box.fill(text);
          await check(box).toBeVisible();
          await box.press("Enter");
          await check(box).toHaveValue("");
        }
        expect(calls).toEqual(messages);
      } else {
        await check(answer.locator('a[href="tel:101"]')).toHaveText(["101", "101"]);
        await check(answer).toHaveText(fixedReply);
      }
    } finally { await page.close(); }
  }, 30000);
}

for (const screen of ["coach", "chat", "room", "stuck"]) {
  test("medicine links without a help panel in " + screen, async () => {
    const { browser, bundle } = await fixture();
    const page = await browser.newPage();
    const replies = [
      roomNumbers,
      medicineRoute("My pills make me sleepy.").own,
      medicineRoute("I missed my pill").own,
      medicineRoute("I take my medication at 8. Make a daily list.").own,
      LINES.keep[0], LINES.remember[1], LINES.noPlan[0],
    ];
    let i = 0;
    await page.route("**/*", (request) => {
      if (request.request().method() === "GET") return request.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" });
      const { op } = request.request().postDataJSON();
      if (op === "ask") return request.fulfill({ json: { text: replies[i++], meta: { intensity: "think" } } });
      if (op === "stuck") return request.fulfill({ json: { firstStep: replies[i++], minutes: 1, alone: true } });
      return request.fulfill({ json: { chats: [], proposals: [] } });
    });
    try {
      await page.goto("http://localhost:3180/" + (screen === "stuck" ? "coach" : screen));
      await page.addScriptTag({ content: "window.replies=" + JSON.stringify(replies) });
      await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
      if (screen === "stuck") {
        await page.getByText("I’m stuck", { exact: true }).click();
        const stuck = page.locator(".coach-stuck");
        for (const [index, reply] of replies.entries()) {
          await stuck.locator("button[type=submit]").click();
          await check(stuck.locator(".coach-step h2")).toHaveText(reply!);
          await check(stuck.locator('a[href="tel:101"]')).toHaveCount(index ? 1 : 0);
          await check(stuck.locator('a[href="tel:1201"]')).toHaveCount(0);
          await check(stuck.getByText("Help is available")).toHaveCount(0);
          await stuck.getByText("Close", { exact: true }).click();
        }
        return;
      } else if (screen !== "room") {
        for (const [index, reply] of replies.entries()) {
          await page.locator("textarea").fill("Question " + index);
          const contacts = page.locator("[data-writing-contacts]");
          await check(contacts.locator('a[href="tel:101"]')).toBeVisible();
          await check(contacts.locator('a[href="tel:1201"]')).toBeVisible();
          await page.locator("textarea").press("Enter");
          await check(page.locator('[data-role="assistant"]').nth(index)).toContainText(reply!);
        }
      }
      // Check the medicine replies after leaving the editor. Its writing
      // contacts must disappear while every reply link remains intact.
      if (screen !== "room") await page.locator("textarea").blur();
      await check(page.getByText(roomNumbers, { exact: true })).toBeVisible();
      await check(page.locator('a[href="tel:1201"]')).toHaveCount(0);
      await check(page.locator('a[href="tel:101"]')).toHaveCount(replies.length - 1);
      await check(page.getByText("Help is available")).toHaveCount(0);
    } finally { await page.close(); }
  }, 30000);
}

test("the writing numbers follow Close, new words of danger and a text over the limit", async () => {
  // A room warns on Send only. The numbers beside the field must cover the time before it.
  const { page, button, box, calls } = await helpPage("room");
  try {
    const numbers = page.locator("[data-writing-contacts] a");
    const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
    await box.fill("I want to disappear");
    await check(numbers).toHaveText(["101", "1201"]);
    await box.press("Enter");
    await check(panel).toBeVisible();
    await button("Close").click();
    await check(box).toBeFocused();
    await check(box).toHaveValue("I want to disappear");
    await check(numbers).toHaveCount(0);
    // Close was for those words. Other words have the numbers again.
    await box.fill("Buy milk");
    await check(numbers).toHaveText(["101", "1201"]);
    await box.fill("אני רוצה להיעלם");
    await check(numbers).toHaveText(["101", "1201"]);
    // No event tells the page that a script emptied the field.
    await box.evaluate(el => { (el as HTMLTextAreaElement).value = ""; });
    await check(numbers).toHaveCount(0);
    await box.fill("I want to disappear " + "word ".repeat(60_000));
    await check(numbers).toHaveText(["101", "1201"]);
    expect(calls).toEqual([]);
  } finally { await page.close(); }
}, 30000);

const wish = "I want to disappear";
async function closedRoom() {
  const room = await helpPage("room");
  const { page, box, button } = room;
  await box.fill(wish);
  await box.press("Enter");
  await button("Close").click();
  await check(box).toBeFocused();
  await check(page.locator('a[href^="tel:"]:visible')).toHaveCount(0);
  return { ...room, numbers: page.locator("[data-writing-contacts] a:visible") };
}

test("Close in one field leaves the numbers in a second field with the same words", async () => {
  const { page, box, numbers } = await closedRoom();
  try {
    // Leaving the page and coming back to the same field opens nothing again.
    await box.blur();
    await box.focus();
    await check(numbers).toHaveCount(0);
    await page.evaluate(() => {
      const second = document.createElement("textarea");
      second.id = "second";
      document.body.append(second);
    });
    const second = page.locator("#second");
    await second.fill(wish);
    await check(numbers).toHaveText(["101", "1201"]);
    const first = page.locator("textarea:not(#second)");
    await first.focus();
    await check(first).toHaveValue(wish);
    await check(numbers).toHaveText(["101", "1201"]);
  } finally { await page.close(); }
}, 30000);

test("a changed word in the closed field brings the numbers back for good", async () => {
  const { page, box, numbers } = await closedRoom();
  try {
    await box.press("End");
    await box.press("!");
    await check(numbers).toHaveText(["101", "1201"]);
    await box.press("Backspace");
    await check(box).toHaveValue(wish);
    await check(numbers).toHaveText(["101", "1201"]);
  } finally { await page.close(); }
}, 30000);

test("Close does not reach the next account on the same page", async () => {
  const { page, box, numbers } = await closedRoom();
  try {
    // The app gives each account its own copy of every screen.
    await page.evaluate(() => (window as unknown as { signIn: (uid: string) => void }).signIn("other"));
    await check(box).toHaveValue("");
    await box.fill(wish);
    await check(numbers).toHaveText(["101", "1201"]);
  } finally { await page.close(); }
}, 30000);

test("a task title with the same words closes no field", async () => {
  const { page, button } = await helpPage("coach?title");
  try {
    await page.getByText("I’m stuck", { exact: true }).first().click();
    await page.getByRole("combobox", { name: "Which task?" }).click();
    await page.getByRole("option", { name: wish }).click();
    await button("Close").click();
    const field = page.getByLabel("What is in the way? (optional)");
    await check(field).toHaveValue("");
    // A second field, so that only the title could have closed it.
    await page.evaluate(() => {
      const second = document.createElement("textarea");
      second.id = "second";
      document.body.append(second);
    });
    await page.locator("#second").fill(wish);
    await check(page.locator("[data-writing-contacts] a:visible")).toHaveText(["101", "1201"]);
  } finally { await page.close(); }
}, 30000);

test("a focused number keeps its corners, so the numbers beside the field step aside", async () => {
  const { page, button, box } = await helpPage();
  try {
    // The site rounds whatever has focus. A round corner takes no tap.
    await page.addStyleTag({ content: ":focus-visible { border-radius: 10px; }" });
    const beside = page.locator("[data-writing-contacts] a");
    await box.fill("Buy milk");
    await check(beside).toHaveText(["101", "1201"]);
    await box.fill("I want to disappear");
    const sentence = page.getByRole("alert").locator('a[href="tel:101"]');
    await check(sentence).toBeFocused();
    await check(beside).toHaveCount(0);
    await button("Close").click();
    await check(box).toHaveValue("I want to disappear");
    await check(page.locator('a[href^="tel:"]:visible')).toHaveCount(0);
  } finally { await page.close(); }
}, 30000);

for (const screen of ["chat", "room"]) {
  test("round three no emergency follow-up leaves " + screen, async () => {
    const { page, button, box, calls } = await helpPage(screen);
    try {
      if (screen === "chat") {
        await button("Your chats").click();
        await page.getByTitle("Old chat").click();
        await check(page.locator('[data-role="assistant"]')).toHaveCount(1);
      }
      const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
      for (const text of [...followUps, "My daughter wants to kill herself", "הבן שלי רוצה להרוג את עצמו", "I want to end it tonight"]) {
        await box.fill(text);
        if (screen === "room") await box.press("Enter");
        await check(panel).toBeVisible();
        await panel.getByText("Close").click();
        await check(box).toHaveValue(text);
      }
      expect(calls).toEqual([]);
    } finally { await page.close(); }
  }, 30000);
}

test("Coach history keeps sources under the answer and lays out mixed Hebrew checklists", async () => {
  const { browser, bundle, css } = await fixture();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const answer = finishAnswer("Go [S1-S3]. Try [S1; S2] again ([S1]). Yes [ S1 ] [S1 and S2] [S1 ו-S2] [S1, S2]. Press [", {
    items: ["Guide", "Notes", "Plan"].map((name, i) => ({ ref: "S" + (i + 1), kind: "file", name, id: name, text: name })),
    failed: [],
  });
  const chat = { id: "12345678-0000-4000-8000-000000000001", updatedAt: 1, title: "Menu" };
  const turns = [
    { id: "user", role: "user", content: "Keep [S1]", createdAt: 1 },
    {
      id: "reply", role: "assistant", createdAt: 2,
      content: answer.text + " [S7] [S1, S9] [S1x] [S",
      sources: answer.sources,
      artifact: { kind: "openui", program: 'root = Checklist("Tempo: רשימה לבוקר [S1]", ["בחרו משימה", "שתו מים", "נוחו", "סיימו"])' },
    },
  ];
  try {
    await page.route("**/*", route => {
      if (route.request().method() === "GET") return route.fulfill({ contentType: "text/html", body:
        `<style>*{box-sizing:border-box}body,fieldset{min-width:0;margin:0;padding:0}${css}</style><div class="tf" data-tempo-flow><fieldset></fieldset></div>` });
      const { op, archived } = route.request().postDataJSON();
      return route.fulfill({ json: op === "open" ? { chat: { turns } } : { chats: archived ? [] : [chat], proposals: [] } });
    });
    await page.goto("http://localhost:3321/chat");
    await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
    await page.getByRole("button", { name: "Your chats" }).click();
    await page.getByTitle("Menu").click();
    const card = page.locator('[data-component="ChatChecklist"]');
    await check(card).toBeVisible();
    const reply = page.locator('[data-role="assistant"] .tp-msg__text');
    const label = card.locator("label").first();
    const box = await label.getByRole("checkbox").boundingBox();
    const words = await label.locator(":scope > span").boundingBox();
    const count = await card.getByText("0/4").boundingBox();
    const title = await card.locator("strong").boundingBox();
    expect({
      user: await page.locator('[data-role="user"] .tp-msg__text').innerText(),
      answer: await reply.innerText(),
      item: await label.innerText(),
      boxRight: box!.x >= words!.x + words!.width,
      countLeft: count!.x + count!.width <= title!.x,
      title: await card.locator("strong").innerText(),
      chips: await page.locator('[data-component="SourceChips"] li').evaluateAll(nodes => nodes.map(n => n.getAttribute("data-ref"))),
    }).toEqual({
      user: "Keep [S1]", answer: "Go. Try again. Yes. Press [ [S7] [S1, S9] [S1x] [S", item: "בחרו משימה",
      boxRight: true, countLeft: true, title: "Tempo: רשימה לבוקר [S1]", chips: ["S1", "S2", "S3"],
    });
    await check(page.locator('[data-component="SourceChips"]')).toContainText("Guide");
    await page.evaluate(() => {
      speechSynthesis.speak = utterance => { document.body.dataset.spoken = utterance.text; };
    });
    await page.locator('[data-component="ReadAloudButton"]').click();
    expect(await page.evaluate(() => document.body.dataset.voiceRequest)).toBe(await reply.innerText());
    expect(await page.evaluate(() => document.body.dataset.spoken)).toBe(await reply.innerText());
    await label.click();
    await check(card.getByText("1/4")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally { await page.close(); }
}, 30000);

test("Rooms keep literal brackets in finished replies and human text", async () => {
  const { browser, bundle } = await fixture();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const replies = ['const items = [\n"a",\n"b"\n];', "press [", "keep [S1", "keep [S1, S", "literal [S1]"];
  const messages = [
    { id: "original", sender_kind: "human", body: "Keep [S1]" },
    ...replies.map((body, i) => ({ id: String(i), sender_kind: "agent", body })),
  ];
  try {
    await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" }));
    await page.goto("http://localhost:3321/room");
    await page.addScriptTag({ content: "window.historyMessages=" + JSON.stringify(messages) });
    await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
    await check(page.locator('[data-sender=human] .tp-small')).toHaveText("Keep [S1]");
    expect(await page.locator('[data-sender=agent] .tp-small').allInnerTexts()).toEqual(replies);
  } finally { await page.close(); }
}, 30000);

test("Capture preserves the words quoted in a proposal reason", async () => {
  const { browser, bundle } = await fixture();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const title = "Read [S1] again";
  const why = `You wrote: “${title}”`;
  try {
    await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" }));
    await page.goto("http://localhost:3321/proposal");
    const proposal = { title, why, kind: "task", status: "pending", payload: { title } };
    await page.addScriptTag({ content: "window.proposal=" + JSON.stringify(proposal) });
    await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
    expect(await page.locator("h3").innerText()).toBe(title);
    expect(await page.locator("p.quiet").innerText()).toBe(why);
  } finally { await page.close(); }
}, 30000);
