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
              import { useEffect, useState } from "react";
              import { createRoot } from "react-dom/client";
              // The address changes without a new screen, as when a person follows a link to another room.
              function Room() {
                const [id, setId] = useState("${ROOM}");
                useEffect(() => { window.go = setId; }, []);
                return <RoomScreen id={id} />;
              }
              import { LocaleProvider } from "@/components/providers/LocaleProvider";
              import { NeedsYouScreen } from "@/components/rooms/NeedsYou";
              import { RoomScreen } from "@/components/rooms/RoomView";
              createRoot(document.querySelector(".content")).render(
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

async function mount(width: number, path = "/rooms", suggested: object = suggestion) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sent: Record<string, unknown>[] = [];
  const room = { waiting: true, gone: false, suggested, revision: 1, answer: { json: { ok: true } } as Answer, onSend: () => {} };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest())
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><body><div class='tf' data-tempo-flow data-screen='room' style='display:block;height:100dvh'><main style='height:100dvh'><header>Tempo</header><div class='content'></div></main></div></body>",
      });
    if (url.pathname !== "/api/rooms") return route.fulfill({ status: 404, json: {} });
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
          items: card.map((c) => ({ kind: "room", id: c.id, reason: "plan", text: "", from: null, to: null, hop: null, brief: room.suggested, revision: room.revision, where: { title: "Garden", href: null }, created_at: null })),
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
  await card.waitFor();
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
    expect(await t.purpose.inputValue()).toBe("Grow beans");
    expect(await t.card.getByRole("button").allTextContents()).toEqual(["Close"]);
    // Words of danger bring the numbers here as well, though nothing can be sent any more.
    await t.purpose.fill("I want to kill myself");
    await t.page.getByRole("link", { name: "1201", exact: true }).click({ trial: true });
    await t.press("Close");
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
    await t.card.waitFor({ state: "detached" });
    await t.page.getByText("This room isn't here.").waitFor();
    await t.close();
  });

  test("a card of one room never shows in another", async () => {
    const t = await mount(width);
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    await t.page.evaluate((id) => (window as unknown as { go: (id: string) => void }).go(id), OTHER_ROOM);
    await t.page.locator(`[data-room-id="${OTHER_ROOM}"]`).waitFor();
    expect(await t.card.count()).toBe(0);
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
