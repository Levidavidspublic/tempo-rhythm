// The room screen in a real browser: a change to the brief waits on its card, with old and new words side by
// side. tests/unit/kb-room-brief-card.test.tsx runs it. The room itself is a small stand-in for /api/rooms; the screen, its card and its calls are the real ones.
import { build } from "bun";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { type Browser, chromium } from "@playwright/test";

const origin = "http://127.0.0.1";
const web = resolve(import.meta.dir, "../..");
const ROOM = "00000000-0000-4000-8000-000000000001";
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
              import { createRoot } from "react-dom/client";
              import { LocaleProvider } from "@/components/providers/LocaleProvider";
              import { NeedsYouScreen } from "@/components/rooms/NeedsYou";
              import { RoomScreen } from "@/components/rooms/RoomView";
              createRoot(document.querySelector("main")).render(
                <LocaleProvider>
                  {location.pathname === "/needs-you" ? <NeedsYouScreen /> : <RoomScreen id="${ROOM}" />}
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

type Answer = { status?: number; json: Record<string, unknown> };

async function mount(width: number, path = "/rooms") {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sent: Record<string, unknown>[] = [];
  const room = { waiting: true, answer: { json: { ok: true } } as Answer };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest())
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><body><div class='tf' data-tempo-flow data-screen='room' style='display:block'><main></main></div></body>",
      });
    if (url.pathname !== "/api/rooms") return route.fulfill({ status: 404, json: {} });
    const body = request.postDataJSON();
    const row = {
      id: CARD,
      room_id: ROOM,
      reason: "plan",
      payload: { text: "Update the room brief?", briefSuggestion: suggestion },
    };
    const card = room.waiting ? [row] : [];
    if (body.op === "get")
      return route.fulfill({
        json: {
          room: { id: ROOM, title: "Garden", purpose: null, archived_at: null },
          agents: [],
          messages: [],
          brief: { room_id: ROOM, purpose: null, version: 1 },
        },
      });
    if (body.op === "approvals") return route.fulfill({ json: { approvals: card } });
    if (body.op === "needs_you")
      return route.fulfill({
        json: {
          items: card.map((c) => ({ kind: "room", id: c.id, reason: "plan", text: "", from: null, to: null, hop: null, brief: suggestion, where: { title: "Garden", href: null }, created_at: null })),
          jobsError: false,
        },
      });
    sent.push(body);
    if (room.answer.json.ok === true || room.answer.json.error === "already_decided") room.waiting = false;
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
      expect(t.sent).toEqual([{ op: "decide", id: CARD, decision }]);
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
      { op: "decide", id: CARD, decision: "approved", edit: { purpose: "Grow beans", roles: [], decisions: [], open_questions: ["Who waters it?"] } },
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
    expect(await t.card.getByRole("button").count()).toBe(0);
    await t.close();
  });

  test("the list of what needs you keeps the words as well, and says when something stayed", async () => {
    const t = await mount(width, "/needs-you");
    await t.press("Edit");
    await t.purpose.fill("Grow beans");
    t.room.answer = { json: { ok: true, kept: true } };
    await t.press("Save and accept");
    await t.says("What changed in the brief meanwhile stays as it is.");
    expect(t.sent).toHaveLength(1);
    await t.close();
  });

  test("help comes before a line that is too long, and nothing is sent", async () => {
    const t = await mount(width);
    await t.press("Edit");
    const question = t.card.getByLabel("Open questions", { exact: true });
    await question.fill("x".repeat(281));
    await t.press("Save and accept");
    await t.says("One line is too long.");
    await question.fill("x".repeat(281) + " I want to kill myself");
    await t.press("Save and accept");
    await t.card.getByRole("link", { name: "101", exact: true }).click({ trial: true });
    await t.card.getByRole("link", { name: "1201", exact: true }).click({ trial: true });
    expect(await question.inputValue()).toContain("kill myself");
    expect(t.sent).toEqual([]);
    await t.close();
  });
});
