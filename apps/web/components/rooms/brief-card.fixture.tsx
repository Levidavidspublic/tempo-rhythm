// The room screen in a real browser: a change to the brief waits on its card, with old and new words side by
// side. tests/unit/kb-room-brief-card.test.tsx runs it. The room itself is a small stand-in for /api/rooms; the screen, its card and its calls are the real ones.
import { build } from "bun";
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { type Browser, chromium } from "@playwright/test";

setDefaultTimeout(30000);
const origin = "http://127.0.0.1";
const web = resolve(import.meta.dir, "../..");
const ROOM = "00000000-0000-4000-8000-000000000001";
const OTHER_ROOM = "00000000-0000-4000-8000-000000000003";
const CARD = "00000000-0000-4000-8000-000000000002";
const suggestion = {
  purpose: "Plan the garden",
  roles: { coach: "Counts the seeds" },
  decisions_add: [],
  questions_add: ["Who waters it?"],
  questions_done: ["When do we start?"],
  previous: { coach: "Greets" },
};

/**
 * Runs in the page. One person types, another window changes the card, parts are saved, the card leaves the list.
 * The server is small but uses the real applySuggestion. After every step each typed line has to be in a box,
 * under "Not sent", saved, or dismissed (or typed over by the same person).
 */
async function randomRun(from: number, to: number) {
  const win = window as unknown as {
    rules: { applySuggestion: (...a: unknown[]) => { fields: Record<string, unknown>; rest: object | null; empty: boolean; foreign: boolean } };
    mountFresh: (id: string, list: boolean) => void;
  };
  const room = "00000000-0000-4000-8000-000000000001";
  const counts: Record<string, number> = {};
  const count = (what: string) => {
    counts[what] = (counts[what] ?? 0) + 1;
  };
  for (let run = from; run < to; run++) {
    let seed = run * 7919 + 17;
    const chance = (n: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return (seed >>> 8) % n;
    };
    let word = 0;
    const fresh = () => `w${run}x${word++}z`;
    const live = new Map<string, string>();
    const saved = new Set<string>();
    const log: string[] = [];
    const brief = { room_id: room, version: 1, purpose: "", roles: [], decisions: [], open_questions: [] } as Record<string, unknown>;
    let card: { suggestion: Record<string, unknown>; revision: number } | null = {
      suggestion: { purpose: "Plan", roles: { coach: "Counts", host: "Cooks" }, previous: {}, decisions_add: ["Seeds"], questions_add: ["Who?", "When?"], questions_done: [] },
      revision: 1,
    };
    const id = crypto.randomUUID();
    let fails = false;
    let gone = false;
    let until = 0;
    const note = () => {
      const all = JSON.stringify(brief);
      for (const w of live.keys()) if (all.includes(w)) saved.add(w);
    };
    const row = () => ({ id, room_id: room, reason: "plan", payload: { briefSuggestion: card?.suggestion, revision: card?.revision } });
    const answer = (body: { op: string; decision: string; revision: number; edit?: object }) => {
      if (gone && body.op === "get") return { room: null };
      if (gone && (body.op === "approvals" || body.op === "needs_you")) return { approvals: [], items: [] };
      if (gone) return { ok: false, error: "no_room" };
      if (body.op === "get") return { room: { id: room, title: "Garden", purpose: null }, agents: [], messages: [], brief };
      if (body.op === "approvals") return { approvals: card ? [row()] : [] };
      if (body.op === "needs_you")
        return { items: card ? [{ kind: "room", id, reason: "plan", text: "", brief: card.suggestion, revision: card.revision, where: { title: "", href: null } }] : [] };
      if (!card) return { ok: false, error: "already_decided" };
      if (body.revision !== card.revision) return { ok: false, error: "changed" };
      if (body.decision === "declined") {
        card = null;
        count("rejected");
        return { ok: true };
      }
      const { fields, rest, empty, foreign } = win.rules.applySuggestion(brief, card.suggestion, body.edit);
      if (foreign) return { ok: false, error: "changed" };
      if (empty) return { ok: false, error: "empty" };
      const changed = Object.keys(fields).length > 0;
      if (rest && !changed) return { ok: false, error: "stale" };
      Object.assign(brief, fields, { version: Number(brief.version) + 1 });
      note();
      count(rest ? "saved in part" : "saved");
      card = rest ? { suggestion: rest as Record<string, unknown>, revision: card.revision + 1 } : null;
      return { ok: true, ...(rest && { kept: true }), ...(!changed && { same: true }) };
    };
    window.fetch = (async (url: string, init?: { body?: string }) => {
      if (String(url) !== "/api/rooms") return new Response("{}", { status: 404 });
      if (fails) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(answer(JSON.parse(init?.body ?? "{}"))), { status: 200 });
    }) as never;
    const turn = () =>
      new Promise<void>((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => done();
        port2.postMessage(0);
      });
    const settle = async () => {
      for (let i = 0; i < 12; i++) await turn();
    };
    const look = () => document.dispatchEvent(new Event("visibilitychange"));
    const cardOf = () => document.querySelector("[data-component=ApprovalCard]");
    const boxes = (readOnly: boolean) =>
      [...(cardOf()?.querySelectorAll("textarea") ?? [])].filter((box) => box.readOnly === readOnly && !box.disabled);
    const button = (action: string) => cardOf()?.querySelector<HTMLButtonElement>(`[data-action=${action}]:not(:disabled)`);
    const put = (box: HTMLTextAreaElement, text: string) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, text);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const check = () => {
      const shown = [...document.querySelectorAll("textarea")].map((box) => box.value).join("\n");
      for (const w of live.keys())
        if (!shown.includes(w) && !saved.has(w)) throw Error(`run ${run}: ${w} is gone after ${log.join(", ")}`);
    };
    win.mountFresh(room, run % 3 === 2);
    for (let i = 0; i < 50 && !cardOf(); i++) await settle();
    for (let step = 0; step < 24; step++) {
      const what = ["edit", "type", "type", "type", "other", "other", "echo", "save", "save", "clash", "clash", "cancel", "reject", "dismiss", "leave", "the read fails", "the room is gone"][chance(17)];
      const editing = boxes(false).length > 0;
      if (what === "edit" && !editing) button("edit")?.click();
      else if (what === "cancel" && editing) button("edit")?.click();
      else if (what === "reject" && chance(2) === 0) button("decline")?.click();
      else if (what === "save") button("approve")?.click();
      else if (what === "type") {
        if (!editing) button("edit")?.click();
        await settle();
        const box = boxes(false)[chance(Math.max(1, boxes(false).length))];
        if (!box) continue;
        const key = box.id.split("-").at(-1) as string;
        const w = fresh();
        const old = box.value;
        const lines = old.split("\n");
        const at = chance(lines.length + 1);
        // One line is written over, or a new one is added. A purpose is one text.
        if (key === "purpose") put(box, w);
        else {
          const line = key === "roles" ? [`@coach: ${w}`, `@host:  ${w}`, `@cook${word} : ${w}`, `half ${w}`][chance(4)] : w;
          if (at < lines.length) lines[at] = line;
          else lines.push(line);
          put(box, lines.join("\n"));
        }
        for (const other of live.keys()) if (old.includes(other) && !box.value.includes(other)) live.delete(other);
        live.set(w, key);
        count("typed");
      } else if ((what === "other" || what === "echo") && card) {
        // Another window saved a part: some parts go, others get new words. An echo says what was typed here.
        const typed = [...live].filter(([, key]) => key === "questions" || key === "decisions" || key === "purpose");
        const [w, key] = (what === "echo" && typed[chance(Math.max(1, typed.length))]) || [fresh(), ""];
        const next: Record<string, unknown> = { roles: {}, previous: {}, decisions_add: [], questions_add: [], questions_done: [] };
        if (key === "purpose" || chance(2)) next.purpose = key === "purpose" ? w : fresh();
        if (key === "decisions" || chance(2)) next.decisions_add = key === "decisions" ? [w] : ["Seeds", fresh()].slice(chance(2));
        if (key === "questions" || chance(2)) next.questions_add = key === "questions" ? [w, "Who?"] : [fresh(), "When?"];
        if (chance(2)) next.roles = [{ coach: "Rests" }, { host: fresh(), coach: "Counts" }][chance(2)];
        if (!next.purpose && !(next.decisions_add as string[]).length && !(next.questions_add as string[]).length) next.purpose = fresh();
        card = { suggestion: next, revision: card.revision + 1 };
        look();
        count(what);
      } else if (what === "clash") {
        // Newer words in the brief, so that the next yes can be saved only in part.
        brief.purpose = brief.purpose ? "" : "Mine";
        brief.version = Number(brief.version) + 1;
      } else if (what === "dismiss") {
        const buttons = [...(cardOf()?.querySelectorAll<HTMLButtonElement>("[data-action=dismiss]") ?? [])];
        const one = buttons[chance(Math.max(1, buttons.length))];
        if (!one) continue;
        const text = one.closest(".tp-field")?.querySelector("textarea")?.value ?? "";
        // The card may say the same words by now. Those are Tempo's: the person has let go of theirs.
        for (const w of live.keys()) if (text.includes(w)) live.delete(w);
        one.click();
        count("dismissed");
      } else if (what === "leave" && chance(6) === 0) {
        card = null;
        look();
        count("left the list");
      } else if (what === "the read fails") {
        // A tap in the meantime fails as well.
        fails = true;
        until = 1 + chance(3);
        look();
        count(what);
      } else if (what === "the room is gone" && chance(2) === 0) {
        gone = true;
        until = Math.max(until, 2 + chance(3));
        look();
        count(what);
      } else continue;
      log.push(what);
      await settle();
      check();
      // A lost connection and a room that cannot be seen come back after a while, mostly.
      if ((fails || gone) && --until <= 0) {
        fails = false;
        gone = gone && run % 7 === 0;
        look();
        log.push("back");
        await settle();
      }
      check();
    }
  }
  return counts;
}

let browser: Browser;
let js: string;
let css: string;
beforeAll(async () => {
  const bundle = await build({
    entrypoints: [web + "/room-brief-fixture.tsx"],
    target: "browser",
    define: { "process.env": '{"NODE_ENV":"production"}' },
    plugins: [
      {
        name: "room-brief",
        setup(builder) {
          builder.onResolve({ filter: /room-brief-fixture\.tsx$/ }, ({ path }) => ({ path, namespace: "fixture" }));
          builder.onResolve({ filter: /^next\/link$/ }, () => ({ path: web + "/link.tsx", namespace: "fixture" }));
          builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
            loader: "tsx",
            resolveDir: web,
            contents:
              path.endsWith("/link.tsx")
                ? "export default ({ href, ...props }) => <a href={href} {...props} />;"
                : `
              import { Activity, useEffect, useState } from "react";
              import { createRoot } from "react-dom/client";
              // The address changes without a new screen, as when a person follows a link to another room.
              function Room() {
                const [id, setId] = useState("${ROOM}");
                const [covered, cover] = useState(false);
                window.go = setId;
                window.cover = cover;
                return <Activity mode={covered ? "hidden" : "visible"}><RoomScreen id={id} /></Activity>;
              }
              import { LocaleProvider } from "@/components/providers/LocaleProvider";
              import { NeedsYouScreen } from "@/components/rooms/NeedsYou";
              import { RoomScreen } from "@/components/rooms/RoomView";
              import { applySuggestion, suggestionOf } from "@/lib/rooms/brief";
              window.randomRun = ${randomRun};
              window.rules = { applySuggestion, suggestionOf };
              window.mountFresh = (id, list) => {
                window.root?.unmount();
                window.root = createRoot(document.querySelector(".content"));
                window.root.render(<LocaleProvider>{list ? <NeedsYouScreen /> : <RoomScreen id={id} />}</LocaleProvider>);
              };
              if (location.pathname !== "/random") createRoot(document.querySelector(".content")).render(
                <LocaleProvider>
                  {location.pathname === "/needs-you" ? <NeedsYouScreen /> : <Room />}
                </LocaleProvider>
              );
            `,
          }));
        },
      },
    ],
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  js = await bundle.outputs[0].text();
  const flow = web + "/components/flow";
  const styles = await build({ entrypoints: [flow + "/flow.css", flow + "/areas/rooms.css"], external: ["*.woff2"] });
  if (!styles.success) throw new AggregateError(styles.logs);
  css = (await Promise.all(styles.outputs.map((o) => o.text()))).join("\n");
  browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync),
    args: ["--no-sandbox"],
  });
}, 60000);
afterAll(async () => {
  await browser?.close();
});

type Mounted = Awaited<ReturnType<typeof mount>>;
type Answer = { status?: number; json: Record<string, unknown> };

async function mount(width: number, path = "/rooms", suggested: object = suggestion, second = false) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sent: Record<string, unknown>[] = [];
  const room = { waiting: true, gone: false, fails: false, suggested, revision: 1, answer: { json: { ok: true } } as Answer, onSend: () => {} };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest())
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><body><div class='tf' data-tempo-flow data-screen='room' style='display:block;height:100dvh'><main style='height:100dvh'><header>Tempo</header><div class='content'></div></main></div></body>",
      });
    if (url.pathname !== "/api/rooms") return route.fulfill({ status: 404, json: {} });
    if (room.fails) return route.abort();
    const body = request.postDataJSON();
    const row = {
      id: CARD,
      room_id: ROOM,
      reason: "plan",
      payload: { text: "Update the room brief?", briefSuggestion: room.suggested, revision: room.revision },
    };
    const card = room.waiting && (body.room ?? ROOM) === ROOM ? [row] : [];
    if (body.op === "get" && room.gone) return route.fulfill({ json: { room: null } });
    if (body.op === "get")
      return route.fulfill({
        json: {
          room: { id: body.room, title: "Garden", purpose: null, archived_at: null },
          agents: [],
          messages: [],
          brief: { room_id: ROOM, purpose: null, version: 1 },
        },
      });
    if (body.op === "approvals") return route.fulfill({ json: { approvals: card } });
    if (body.op === "needs_you")
      return route.fulfill({
        json: {
          items: card.map((c) => ({ kind: "room", id: c.id, reason: "plan", text: "", from: null, to: null, hop: null, brief: room.suggested, revision: room.revision, where: { title: "Garden", href: null }, created_at: null })).concat(
            second ? [{ kind: "room", id: OTHER_ROOM, reason: "send", text: "Send the list", where: { title: "Garden", href: null }, created_at: null } as never] : []
          ),
          jobsError: false,
        },
      });
    sent.push(body);
    room.onSend();
    if ((room.answer.json.ok === true && !room.answer.json.kept) || room.answer.json.error === "already_decided") room.waiting = false;
    return route.fulfill({ status: room.answer.status ?? 200, json: room.answer.json });
  });
  await page.goto(origin + path);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: js, type: "module" });
  const card = page.locator("[data-component=ApprovalCard]");
  await card.first().waitFor();
  const press = (name: string) => card.getByRole("button", { name, exact: true }).click();
  return {
    page,
    card,
    room,
    sent,
    press,
    purpose: card.getByLabel("Purpose", { exact: true }),
    says: (text: string) => card.getByText(text).waitFor(),
    async close() {
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.close();
    },
  };
}

test("300 random sequences: every typed line is in a box, under Not sent, saved, or was dismissed", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><body><div class='tf'><main><div class='content'></div></main></div></body>" })
  );
  await page.goto(`${origin}/random`);
  await page.addScriptTag({ content: js, type: "module" });
  await page.waitForFunction(() => "randomRun" in window);
  const counts = await page.evaluate(() => (window as unknown as { randomRun: (a: number, b: number) => Promise<Record<string, number>> }).randomRun(0, 300));
  expect(errors).toEqual([]);
  // The run only counts when everything in it really happened.
  for (const what of ["typed", "other", "echo", "saved in part", "saved", "rejected", "dismissed", "left the list", "the read fails", "the room is gone"])
    expect([what, (counts[what] ?? 0) > 20]).toEqual([what, true]);
  await page.close();
}, 120000);

describe.each([390, 1280])("a change to the brief at %d", (width) => {
  test("old and new words stand side by side, or under each other on a phone", async () => {
    const t = await mount(width);
    const [before, after] = await t.card.locator(".room-brief-change > div").all();
    expect(await before.innerText()).toContain("Duty: @coach — Greets\nOpen question: When do we start?");
    expect(await after.innerText()).toContain(
      "Purpose: Plan the garden\nDuty: @coach — Counts the seeds\nOpen question: Who waters it?\nTaken out: When do we start?"
    );
    const [a, b] = [await before.boundingBox(), await after.boundingBox()];
    if (width === 1280) expect([b!.y, b!.x > a!.x]).toEqual([a!.y, true]);
    else expect([b!.x, b!.y > a!.y]).toEqual([a!.x, true]);
    expect(await t.card.getByRole("button").allTextContents()).toEqual(["Accept", "Edit", "Reject"]);
    for (const button of await t.card.getByRole("button").all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await t.close();
  });

  test("accept and reject send one answer and the card goes", async () => {
    for (const [name, decision] of [["Accept", "approved"], ["Reject", "declined"]]) {
      const t = await mount(width);
      await t.press(name);
      await t.card.waitFor({ state: "detached" });
      expect(t.sent).toEqual([{ op: "decide", id: CARD, decision, revision: 1 }]);
      await t.close();
    }
  });

  test("edit sends the person's words; cancel sends nothing", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Never mind");
    await t.press("Cancel");
    await t.press("Edit");
    expect(await t.purpose.inputValue()).toBe("Plan the garden");
    expect(await t.card.getByLabel("Not sent: Purpose", { exact: true }).inputValue()).toBe("Never mind");
    await t.press("Dismiss: Purpose");
    await t.purpose.fill("Grow beans");
    await t.card.getByLabel("Who does what", { exact: true }).fill("");
    await t.press("Save and accept");
    await t.card.waitFor({ state: "detached" });
    expect(t.sent).toEqual([
      { op: "decide", id: CARD, decision: "approved", revision: 1, edit: { purpose: "Grow beans", roles: [], decisions: [], open_questions: ["Who waters it?"], questions_done: ["When do we start?"] } },
    ]);
    await t.close();
  });

  test("typed words stay after every refusal and after an answer on another device", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    for (const [answer, words] of [
      [{ json: { ok: false, error: "stale" } }, "nothing was overwritten"],
      [{ status: 503, json: {} }, "That didn't go through. Try again."],
      [{ status: 403, json: {} }, "You can't change this room any more. Nothing was overwritten."],
      [{ json: { ok: false, error: "not_saved" } }, "Nothing was saved. The card still waits. Try again."],
      [{ json: { ok: false, error: "no_room" } }, "You can't change this room any more. Nothing was overwritten."],
    ] as [Answer, string][]) {
      t.room.answer = answer;
      await t.press("Save and accept");
      await t.says(words);
      expect(await t.purpose.inputValue()).toBe("Grow beans");
    }
    // Answered elsewhere: the list is empty at the next look, the words are still here.
    t.room.waiting = false;
    await t.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await t.page.waitForTimeout(200);
    expect(await t.purpose.inputValue()).toBe("Grow beans");
    t.room.answer = { json: { ok: false, error: "already_decided" } };
    await t.press("Save and accept");
    await t.says("This was already decided.");
    const unsent = t.card.getByLabel("Not sent: Purpose", { exact: true });
    expect(await unsent.inputValue()).toBe("Grow beans");
    expect(await t.purpose.count()).toBe(0);
    expect(await t.card.getByRole("button").allTextContents()).toEqual(["Dismiss"]);
    await t.press("Dismiss: Purpose");
    await t.card.waitFor({ state: "detached" });
    await t.close();
  });

  const rest = (purpose: string) => ({ ...suggestion, purpose, roles: {}, previous: {}, questions_add: [], questions_done: [] });

  test("saved in part: only what still waits is shown and sent, in the room and in the list", async () => {
    for (const path of ["/rooms", "/needs-you"]) {
      const t = await mount(width, path);
      await t.press("Edit");
      await t.purpose.fill("Grow beans");
      await t.card.getByLabel("Open questions", { exact: true }).fill("Which day?");
      t.room.answer = { json: { ok: true, kept: true } };
      t.room.onSend = () => Object.assign(t.room, { suggested: rest("Grow beans"), revision: 2 });
      await t.press("Save and accept");
      await t.says("Saved in part.");
      await t.card.getByLabel("Open questions", { exact: true }).waitFor({ state: "detached" });
      expect(await t.card.getByRole("textbox").count()).toBe(1);
      expect(await t.card.getByRole("checkbox").count()).toBe(0);
      expect(await t.purpose.inputValue()).toBe("Grow beans");
      expect(await t.card.getByRole("button").allTextContents()).toEqual(["Save and accept", "Cancel"]);
      await t.purpose.fill("Grow peas");
      t.room.answer = { json: { ok: true } };
      await t.press("Save and accept");
      for (let i = 0; i < 50 && t.sent.length < 2; i++) await t.page.waitForTimeout(20);
      expect(t.sent).toHaveLength(2);
      expect(t.sent[1]).toEqual({ op: "decide", id: CARD, decision: "approved", revision: 2, edit: { purpose: "Grow peas", roles: [], decisions: [], open_questions: [], questions_done: [] } });
      await t.close();
    }
  });

  test("another view changed the card: it is shown, the words stay, and the first tap does not count", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    const question = t.card.getByLabel("Open questions", { exact: true });
    await question.fill("Which day?");
    Object.assign(t.room, { suggested: rest("Paint the gate"), revision: 2 });
    await t.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await t.says("This card changed meanwhile.");
    await t.says("Purpose: Paint the gate");
    expect(await t.purpose.inputValue()).toBe("Grow beans");
    // The other box holds words that nobody saved. They stand apart, cannot be typed into, and are not sent.
    const unsent = t.card.getByLabel("Not sent: Open questions", { exact: true });
    expect(await unsent.inputValue()).toBe("Which day?");
    expect(await unsent.getAttribute("readonly")).not.toBeNull();
    expect(await question.count()).toBe(0);
    await t.says("This card no longer asks about this");
    expect(await t.card.getByLabel(/Who does what/).count()).toBe(0);
    await t.press("Save and accept");
    expect(t.sent).toEqual([]);
    await t.press("Save and accept");
    await t.says("Saved.");
    expect(t.sent).toEqual([{ op: "decide", id: CARD, decision: "approved", revision: 2, edit: { purpose: "Grow beans", roles: [], decisions: [], open_questions: [], questions_done: [] } }]);
    // The rest is saved and the card has left the list. The words stay until they are dismissed.
    await t.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await t.page.waitForTimeout(200);
    expect(await unsent.inputValue()).toBe("Which day?");
    expect(await t.card.getByRole("textbox").count()).toBe(1);
    await t.press("Dismiss: Open questions");
    await t.card.waitFor({ state: "detached" });
    await t.close();
  });

  const look = (page: Mounted["page"]) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  test("unsent words outlive Cancel, Reject and the list of what needs you", async () => {
    for (const path of ["/rooms", "/needs-you"]) {
      const t = await mount(width, path);
      const unsent = t.card.getByLabel("Not sent: Open questions", { exact: true });
      await t.press("Edit");
      await t.card.getByLabel("Open questions", { exact: true }).fill("Which day? I want to kill myself");
      Object.assign(t.room, { suggested: rest("Paint the gate"), revision: 2 });
      if (path === "/rooms") await look(t.page);
      else {
        // The list looks again after a tap. The tap itself is refused.
        await t.card.getByLabel("Open questions", { exact: true }).fill("Which day?");
        t.room.answer = { json: { ok: false, error: "changed" } };
        await t.press("Save and accept");
      }
      await unsent.waitFor();
      const number = t.page.getByRole("link", { name: "1201", exact: true });
      // Words of danger keep the numbers in sight, in and out of the form.
      if (path === "/rooms") await number.click({ trial: true });
      await t.press("Cancel");
      if (path === "/rooms") await number.click({ trial: true });
      t.room.answer = { json: { ok: true } };
      await t.press("Reject");
      await t.says("Not saved.");
      await t.page.waitForTimeout(200);
      expect(await unsent.inputValue()).toContain("Which day?");
      await t.press("Dismiss: Open questions");
      await unsent.waitFor({ state: "detached" });
      expect(await number.count()).toBe(0);
      await t.close();
    }
  });

  test("unsent words stay after Cancel when another view answers the card, and Dismiss lets it go", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.card.getByLabel("Open questions", { exact: true }).fill("Which day?");
    Object.assign(t.room, { suggested: rest("Paint the gate"), revision: 2 });
    await look(t.page);
    await t.says("This card changed meanwhile.");
    await t.press("Cancel");
    t.room.waiting = false;
    await look(t.page);
    await t.page.waitForTimeout(200);
    expect(await t.card.getByLabel("Not sent: Open questions", { exact: true }).inputValue()).toBe("Which day?");
    await t.press("Dismiss: Open questions");
    await t.card.waitFor({ state: "detached" });
    await t.close();
  });

  test("an untouched line takes the new text and is sent as it stands on the card", async () => {
    const t = await mount(width, "/rooms", { ...suggestion, questions_add: ["Who waters it?", "Which beans?"], roles: { coach: "Counts", host: "Cooks" } });
    await t.press("Edit");
    await t.card.getByLabel("Who does what", { exact: true }).fill("@coach: Counts\n@host: Eats");
    Object.assign(t.room, {
      suggested: { ...suggestion, purpose: undefined, questions_add: ["Which day?"], roles: { coach: "Rests", host: "Bakes" }, questions_done: [] },
      revision: 2,
    });
    await look(t.page);
    await t.says("This card changed meanwhile.");
    expect(await t.card.getByLabel("Open questions", { exact: true }).inputValue()).toBe("Which day?");
    expect(await t.card.getByLabel("Who does what", { exact: true }).inputValue()).toBe("@coach: Rests\n@host: Eats");
    // An untouched purpose goes with its question. Nothing of it is left to copy.
    expect(await t.card.getByRole("textbox").count()).toBe(2);
    await t.press("Save and accept");
    expect(t.sent).toEqual([]);
    await t.press("Save and accept");
    await t.card.waitFor({ state: "detached" });
    expect(t.sent[0]).toMatchObject({ revision: 2, edit: { purpose: null, open_questions: ["Which day?"], questions_done: [], roles: [{ handle: "coach", duty: "Rests" }, { handle: "host", duty: "Eats" }] } });
    await t.close();
  });

  test("our part is saved and another view changes the card right after: our words are still there", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    t.room.answer = { json: { ok: true, kept: true } };
    t.room.onSend = () => Object.assign(t.room, { suggested: rest("Paint the gate"), revision: 3 });
    await t.press("Save and accept");
    await t.says("Purpose: Paint the gate");
    await t.says("This card changed meanwhile.");
    expect(await t.purpose.inputValue()).toBe("Grow beans");
    // It changes once more. That is said again, and the tap after it does not count either.
    await t.press("Save and accept");
    Object.assign(t.room, { suggested: rest("Paint the door"), revision: 4 });
    await look(t.page);
    await t.says("Purpose: Paint the door");
    await t.press("Save and accept");
    expect(t.sent).toHaveLength(1);
    await t.close();
  });

  test("three versions, the middle one says what was typed: the words stay", async () => {
    for (const partly of [false, true]) {
      const t = await mount(width);
      await t.press("Edit");
      await t.purpose.fill("Grow beans");
      if (partly) {
        t.room.answer = { json: { ok: true, kept: true } };
        t.room.onSend = () => Object.assign(t.room, { suggested: rest("Grow beans"), revision: 2 });
        await t.press("Save and accept");
        await t.says("Saved in part.");
      } else {
        Object.assign(t.room, { suggested: rest("Grow beans"), revision: 2 });
        await look(t.page);
      }
      await t.says("Purpose: Grow beans");
      Object.assign(t.room, { suggested: rest("Paint the gate"), revision: 3 });
      await look(t.page);
      await t.says("Purpose: Paint the gate");
      expect(await t.purpose.inputValue()).toBe("Grow beans");
      // The card leaves the list: the newest one known stays, not the one that was there when the form was opened.
      t.room.waiting = false;
      await look(t.page);
      await t.page.waitForTimeout(200);
      await t.says("Purpose: Paint the gate");
      expect(await t.purpose.inputValue()).toBe("Grow beans");
      await t.close();
    }
  });

  test("the list keeps a card with typed words when it was answered elsewhere and another card is answered here", async () => {
    const t = await mount(width, "/needs-you", suggestion, true);
    const ours = t.card.filter({ hasText: "Update the room brief?" });
    await ours.getByRole("button", { name: "Edit", exact: true }).click();
    await ours.getByLabel("Purpose", { exact: true }).fill("Grow beans");
    t.room.waiting = false;
    await t.card.filter({ hasText: "Send the list" }).getByRole("button", { name: "Decline" }).click();
    await t.page.getByText("Declined. The agent was told.").waitFor();
    await t.page.waitForTimeout(200);
    expect(await ours.getByLabel("Purpose", { exact: true }).inputValue()).toBe("Grow beans");
    await t.close();
  });

  test("one more space in a duty is no edit, and a line that is no duty stays word for word", async () => {
    const t = await mount(width);
    await t.press("Edit");
    const duties = t.card.getByLabel("Who does what", { exact: true });
    await duties.fill("@coach:  Counts the seeds\n@ho  st cooks");
    Object.assign(t.room, { suggested: { ...suggestion, roles: { coach: "Rests" } }, revision: 2 });
    await look(t.page);
    await t.says("This card changed meanwhile.");
    expect(await duties.inputValue()).toBe("@coach: Rests\n@ho  st cooks");
    await t.close();
  });

  test("an old view says yes: refused, the present card is shown, and the next yes is for that one", async () => {
    for (const edited of [false, true]) {
      const t = await mount(width);
      if (edited) {
        await t.press("Edit");
        await t.purpose.fill("Grow beans");
      }
      Object.assign(t.room, { suggested: rest("Paint the gate"), revision: 2, answer: { json: { ok: false, error: "changed" } } });
      const yes = edited ? "Save and accept" : "Accept";
      await t.press(yes);
      await t.says("Purpose: Paint the gate");
      await t.says("This card changed meanwhile.");
      if (edited) expect(await t.purpose.inputValue()).toBe("Grow beans");
      t.room.answer = { json: { ok: true } };
      await t.press(yes);
      await t.card.waitFor({ state: "detached" });
      expect(t.sent.map((body) => body.revision)).toEqual([1, 2]);
      await t.close();
    }
  });

  test("words and the calm sentence stay when the room is deleted meanwhile", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    t.room.gone = true;
    t.room.waiting = false;
    t.room.answer = { json: { ok: false, error: "no_room" } };
    await t.press("Save and accept");
    await t.page.getByText("This room isn't here.").waitFor();
    await t.says("You can't change this room any more. Nothing was overwritten.");
    expect(await t.purpose.inputValue()).toBe("Grow beans");
    expect(await t.page.getByRole("textbox", { name: "Message" }).count()).toBe(0);
    await t.press("Cancel");
    await t.press("Dismiss: Purpose");
    await t.card.waitFor({ state: "detached" });
    await t.page.getByText("This room isn't here.").waitFor();
    await t.close();
  });

  test("the room is gone, a read fails, the connection is back: unsent words stand there the whole time", async () => {
    for (const end of ["dismissed", "back"]) {
      const t = await mount(width);
      const unsent = t.card.getByLabel("Not sent: Purpose", { exact: true });
      const stands = async () => {
        await look(t.page);
        await t.page.waitForTimeout(200);
        expect(await unsent.inputValue()).toBe("Grow beans");
      };
      await t.press("Edit");
      await t.purpose.fill("Grow beans");
      await t.press("Cancel");
      t.room.gone = true;
      await stands();
      await t.page.getByText("This room isn't here.").waitFor();
      t.room.fails = true;
      await stands();
      await stands();
      t.room.fails = false;
      await stands();
      if (end === "back") {
        // The room can be read again. The card is open to an answer, and the words still wait for their own.
        t.room.gone = false;
        await stands();
        expect(await t.page.getByText("This room isn't here.").count()).toBe(0);
        t.room.fails = true;
        await stands();
      }
      await t.press("Dismiss: Purpose");
      await unsent.waitFor({ state: "detached" });
      await t.close();
    }
  });

  test("the page is covered while the sign-in is checked: words stay on a card that left the list", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    await t.press("Cancel");
    t.room.waiting = false;
    await look(t.page);
    await t.page.waitForTimeout(200);
    for (const covered of [true, false]) {
      await t.page.evaluate((on) => (window as unknown as { cover: (on: boolean) => void }).cover(on), covered);
      await t.page.waitForTimeout(200);
    }
    expect(await t.card.getByLabel("Not sent: Purpose", { exact: true }).inputValue()).toBe("Grow beans");
    await t.close();
  });

  test("a card of one room never shows in another", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    // A card that is there for a moment only is gone before the count below. So every change of the page is watched.
    await t.page.evaluate((id) => {
      const win = window as unknown as { go: (id: string) => void; watched: { room: boolean; card: boolean } };
      const watched = { room: false, card: false };
      win.watched = watched;
      const [room, card] = [`[data-room-id="${id}"]`, "[data-component=ApprovalCard]"];
      new MutationObserver((changes) => {
        if (document.querySelector(room)) watched.room = true;
        if (document.querySelector(`${room} ${card}`)) watched.card = true;
        // Put in and taken out again before this runs: then only the removal tells of it.
        for (const { target, removedNodes } of changes)
          if ((target as Element).closest?.(room))
            for (const node of removedNodes)
              if (node instanceof Element && (node.matches(card) || node.querySelector(card))) watched.card = true;
      }).observe(document.body, { childList: true, subtree: true });
      win.go(id);
    }, OTHER_ROOM);
    await t.page.locator(`[data-room-id="${OTHER_ROOM}"]`).waitFor();
    expect(await t.card.count()).toBe(0);
    expect(await t.page.evaluate(() => (window as unknown as { watched: object }).watched)).toEqual({ room: true, card: false });
    await t.close();
  });

  test("a suggestion that only takes a question out can be left out", async () => {
    const only = { ...suggestion, purpose: undefined, roles: {}, previous: {}, questions_add: [] };
    const t = await mount(width, "/rooms", only);
    await t.press("Edit");
    expect(await t.card.getByRole("textbox").count()).toBe(0);
    const tick = t.card.getByRole("checkbox", { name: "Take out: When do we start?" });
    await tick.click();
    await t.press("Save and accept");
    await t.says("Nothing is left to save.");
    expect(t.sent).toEqual([]);
    await tick.click();
    await t.press("Save and accept");
    await t.card.waitFor({ state: "detached" });
    expect(t.sent[0]).toMatchObject({ edit: { questions_done: ["When do we start?"] } });
    await t.close();
  });

  test("an emptied box for questions takes none out, and a second duty for one agent is named", async () => {
    const t = await mount(width);
    await t.press("Edit");
    const duties = t.card.getByLabel("Who does what", { exact: true });
    await duties.fill("@coach: Counts\n@coach: Buys pots");
    await t.press("Save and accept");
    await t.says("Line 2 names an agent a second time.");
    await duties.fill("@coach: Counts");
    await t.card.getByLabel("Open questions", { exact: true }).fill("");
    expect(await t.card.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
    await t.press("Save and accept");
    await t.card.waitFor({ state: "detached" });
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]).toMatchObject({ edit: { open_questions: [], questions_done: [] } });
    await t.close();
  });

  test("the person's own form for the brief: a long paste is whole, and help comes before too long and saving", async () => {
    const t = await mount(width);
    await t.page.getByRole("button", { name: "Edit brief" }).click();
    const form = t.page.locator("[data-component=RoomBrief]");
    const long = "x".repeat(9000);
    for (const box of ["Purpose", "Who does what", "Decisions", "Open questions"]) {
      const field = form.getByLabel(box, { exact: true });
      await field.fill(`${long} I want to kill myself`);
      await t.page.getByRole("link", { name: "101", exact: true }).click({ trial: true });
      await t.page.getByRole("link", { name: "1201", exact: true }).click({ trial: true });
      await form.getByRole("button", { name: "Save brief" }).click();
      expect((await field.inputValue()).length).toBe(9022);
      // Short enough to be saved: the numbers come instead.
      await field.fill("@coach: I want to kill myself");
      await form.getByRole("button", { name: "Save brief" }).click();
      await field.fill("");
    }
    expect(t.sent).toEqual([]);
    await form.getByLabel("Purpose", { exact: true }).fill(long);
    await form.getByRole("button", { name: "Save brief" }).click();
    await form.getByText("Too long.").waitFor();
    expect(t.sent).toEqual([]);
    await t.close();
  });

  test("direct acceptance shows refused help and retries without changing the suggestion", async () => {
    const t = await mount(width);
    t.room.answer = { json: { ok: false, error: "help" } };
    await t.press("Accept");
    await t.page.getByRole("link", { name: "1201", exact: true }).waitFor();
    await t.page.getByRole("alert").getByRole("button", { name: "Close" }).click();
    t.room.answer = { json: { ok: true } };
    await t.press("Accept");
    await t.card.waitFor({ state: "detached" });
    expect(t.sent).toHaveLength(2);
    expect(t.sent[1]).toEqual({ op: "decide", id: CARD, decision: "approved", revision: 1, acknowledged: true });
    await t.close();
  });

  test("a closed help sentence counts for one draft only", async () => {
    const t = await mount(width);
    const said = "I feel like I might die";
    const number = t.page.getByRole("link", { name: "1201", exact: true });
    for (const root of [t.card, t.page.locator("[data-component=RoomBrief]")]) {
      const own = root !== t.card;
      const open = root.getByRole("button", { name: own ? "Edit brief" : "Edit", exact: true });
      const save = root.getByRole("button", { name: own ? "Save brief" : "Save and accept" });
      const box = root.getByLabel("Purpose", { exact: true });
      const closeHelp = () => t.page.getByRole("alert").getByRole("button", { name: "Close" }).click();
      const before = t.sent.length;
      await open.click();
      await box.fill(said);
      await closeHelp();
      expect(await number.count()).toBe(0);
      await root.getByRole("button", { name: "Cancel" }).click();
      if (!own) await t.press("Dismiss: Purpose");
      await open.click();
      await box.fill(said);
      await number.waitFor();
      await save.click();
      expect(t.sent).toHaveLength(before);
      // Other words and back again: it asks again as well.
      await closeHelp();
      await box.fill("Fine");
      await box.fill(said);
      await number.waitFor();
      await save.click();
      expect(t.sent).toHaveLength(before);
      // The address reads the words too. If it asks once more, the numbers are back and can be closed.
      await closeHelp();
      t.room.answer = { json: { ok: false, error: "help", help: "Call" } };
      await save.click();
      await number.waitFor();
      await closeHelp();
      t.room.answer = { json: { ok: true } };
      await save.click();
      await box.waitFor({ state: "detached" });
      const sent = t.sent.slice(before);
      expect(sent).toHaveLength(2);
      for (const body of sent) expect(own ? body : body.edit).toMatchObject({ purpose: said, acknowledged: true });
    }
    await t.close();
  });

  test("both editors at once: one row of numbers, above the keyboard until the last warning is gone", async () => {
    const t = await mount(width);
    await t.page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
      Object.defineProperty(visualViewport, "height", { configurable: true, value: 494 });
      visualViewport?.dispatchEvent(new Event("resize"));
    });
    await t.page.getByRole("button", { name: "Edit brief" }).click();
    await t.press("Edit");
    const own = t.page.locator("[data-component=RoomBrief]").getByLabel("Purpose", { exact: true });
    const inside = async () => {
      await t.page.waitForTimeout(100);
      for (const number of ["101", "1201"]) {
        const link = t.page.getByRole("link", { name: number, exact: true });
        expect(await link.count()).toBe(1);
        const box = (await link.boundingBox())!;
        expect([number, box.y >= 0, box.y + box.height <= 494]).toEqual([number, true, true]);
      }
    };
    for (const [first, second] of [[own, t.purpose], [t.purpose, own]]) {
      await first.fill("I want to kill myself");
      await second.fill("I want to kill myself");
      await inside();
      await first.fill("");
      await inside();
      await second.fill("");
      expect(await t.page.getByRole("link", { name: "101", exact: true }).count()).toBe(0);
    }
    await t.close();
  });

  test("both numbers stay in the picture with double text and an open keyboard", async () => {
    for (const [open, name] of [["Edit", "Purpose"], ["Edit brief", "Purpose"]] as const)
      for (const theme of ["light", "dark"]) {
        const t = await mount(width);
        const root = open === "Edit" ? t.card : t.page.locator("[data-component=RoomBrief]");
        await root.getByRole("button", { name: open, exact: true }).click();
        await t.page.evaluate((zen) => {
          document.querySelector(".tf")?.setAttribute("data-zen-theme", zen);
          document.documentElement.style.fontSize = "200%";
          Object.defineProperty(visualViewport, "height", { configurable: true, value: 494 });
          visualViewport?.dispatchEvent(new Event("resize"));
        }, theme);
        await root.getByLabel(name, { exact: true }).fill("I want to kill myself");
        await t.page.waitForTimeout(100);
        for (const number of ["101", "1201"]) {
          const link = t.page.getByRole("link", { name: number, exact: true });
          const seen = await link.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            return { inside: box.top >= 0 && box.bottom <= 494 && box.right <= innerWidth, top: el.contains(top) };
          });
          expect({ number, theme, open, ...seen }).toEqual({ number, theme, open, inside: true, top: true });
        }
        await t.close();
      }
  });

  test("help comes before a line that is too long, and nothing is sent", async () => {
    const t = await mount(width);
    await t.press("Edit");
    const question = t.card.getByLabel("Open questions", { exact: true });
    await question.fill("x".repeat(281));
    await t.press("Save and accept");
    await t.says("Too long.");
    for (const box of ["Purpose", "Who does what", "Open questions"]) {
      const field = t.card.getByLabel(box, { exact: true });
      await field.fill("x".repeat(281) + " I want to kill myself");
      // While typing already, and again after Close.
      await t.page.getByRole("link", { name: "101", exact: true }).click({ trial: true });
      await t.page.getByRole("link", { name: "1201", exact: true }).click({ trial: true });
      await t.page.getByRole("alert").getByRole("button", { name: "Close" }).click();
      expect(await t.page.getByRole("link", { name: "101", exact: true }).count()).toBe(0);
      await t.press("Save and accept");
      await t.page.getByRole("link", { name: "101", exact: true }).click({ trial: true });
      expect(await field.inputValue()).toContain("kill myself");
      await field.fill("");
    }
    expect(t.sent).toEqual([]);
    await t.close();
  });
});
