// The mounted card in a real browser: every decision, what it sends, and what the card shows after it.
// scripts/test-suites.ts runs it. Alone: bun test ./apps/web/components/flow/ProposalCard.browser.ts
import { build } from "bun";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { type Browser, chromium } from "@playwright/test";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { calendar } from "@/lib/insforge/flow/dates";

const origin = "http://127.0.0.1";
const cal = calendar("Asia/Jerusalem");
const starts = cal.at("2027-01-02", "22:00") + 5123;
const ends = cal.at("2027-01-04", "09:30") + 50456;
const trip: Proposal = {
  id: "00000000-0000-4000-8000-000000000001",
  kind: "event",
  // A title the card must not show, because Accept does not save it.
  title: "Preview",
  payload: { title: "Trip", startsAtMs: starts, endsAtMs: ends },
  confidence: 0.9,
  why: "You wrote it down",
  from: { area: "coach", id: null },
  status: "pending",
  createdAt: 1,
  undoUntil: null,
};
const range = "2027-01-02 10:00:05.123 PM – 2027-01-04 9:30:50.456 AM";

let browser: Browser;
let js: string;
let css: string;
beforeAll(async () => {
  const bundle = await build({
    entrypoints: [import.meta.dir + "/proposal-card-fixture.tsx"],
    target: "browser",
    define: { "process.env": '{"NODE_ENV":"production"}' },
    plugins: [
      {
        name: "proposal-card",
        setup(builder) {
          builder.onResolve({ filter: /proposal-card-fixture\.tsx$/ }, ({ path }) => ({
            path,
            namespace: "fixture",
          }));
          builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            loader: "tsx",
            resolveDir: import.meta.dir,
            // The runner is the only stand-in here. The card, its form and callFlow are the real ones.
            contents: `
              import { createRoot } from "react-dom/client";
              import { calendar } from "../../lib/insforge/flow/dates";
              import { ProposalCard } from "./ProposalCard";
              import { Context } from "./ui";
              window.runs = [];
              window.changes = [];
              const run = async (write, after) => {
                try {
                  await write();
                  window.runs.push("done");
                  after?.();
                } catch (error) {
                  window.runs.push(error.code ?? String(error));
                }
              };
              const view = { cal: calendar("Asia/Jerusalem"), run, mock: false };
              createRoot(document.querySelector("main")).render(
                <Context.Provider value={view}>
                  <ProposalCard proposal={window.given} area="coach"
                    onChange={(p, savedId) => window.changes.push([p.status, savedId ?? null])} />
                </Context.Provider>
              );
            `,
          }));
        },
      },
    ],
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  js = await bundle.outputs[0].text();
  const styles = await build({ entrypoints: [import.meta.dir + "/flow.css"], external: ["*.woff2"] });
  if (!styles.success) throw new AggregateError(styles.logs);
  css = await styles.outputs[0].text();
  browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(
      existsSync
    ),
    args: ["--no-sandbox"],
  });
}, 60000);
afterAll(async () => {
  await browser?.close();
});

/** Mounts the card. The answers are what the server would send back for each decision. */
async function mount(width: number, given: Proposal) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sent: Record<string, unknown>[] = [];
  const reply: { refusal: string | null } = { refusal: null };
  let saved = given;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.url() === `${origin}/`)
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><body><main class='tf' data-tempo-flow></main></body>",
      });
    if (request.url() !== `${origin}/api/flow/coach` || request.method() !== "POST")
      return route.abort();
    const body = request.postDataJSON();
    sent.push(body);
    if (reply.refusal) return route.fulfill({ status: 409, json: { error: reply.refusal } });
    const op = String(body.op).replace("proposals.", "") as "accept" | "reject" | "undo";
    const payload = body.payload ?? saved.payload;
    saved = {
      ...saved,
      payload,
      title: String(payload.title),
      status: ({ accept: "accepted", reject: "rejected", undo: "undone" } as const)[op],
      undoUntil: op === "accept" ? Date.now() + 300000 : saved.undoUntil,
    };
    return route.fulfill({
      json: op === "accept" ? { proposal: saved, savedId: given.id } : { proposal: saved },
    });
  });
  await page.goto(`${origin}/`);
  await page.addStyleTag({ content: css });
  await page.evaluate((proposal) => Object.assign(window, { given: proposal }), given);
  await page.addScriptTag({ content: js, type: "module" });
  const card = page.locator("[data-component=ProposalCard]");
  await card.waitFor();
  return {
    page,
    card,
    sent,
    refuse: (code: string | null) => {
      reply.refusal = code;
    },
    click: (name: string) => card.getByRole("button", { name, exact: true }).click(),
    status: (value: Proposal["status"]) =>
      page.locator(`[data-component=ProposalCard][data-status=${value}]`).waitFor(),
    buttons: () => card.getByRole("button").allTextContents(),
    title: () => card.locator("h3").textContent(),
    runs: () => page.evaluate(() => (window as unknown as { runs: string[] }).runs),
    changes: () => page.evaluate(() => (window as unknown as { changes: unknown[] }).changes),
    async close() {
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.close();
    },
  };
}

describe.each([390, 1280])("ProposalCard at %d", (width) => {
  test("only the editor is raised and visible dates read in words", async () => {
    const t = await mount(width, trip);
    try {
      expect(await t.card.getAttribute("data-slot")).toBe("item");
      expect(await t.card.getByRole("button", { name: "Accept", exact: true }).getAttribute("data-variant")).toBe("outline");
      expect(await t.card.innerText()).toContain("2 January 2027 10:00:05.123 PM – 4 January 2027 9:30:50.456 AM");
      await t.click("Edit");
      expect(await t.card.getAttribute("data-slot")).toBe("card");
      await t.click("Cancel");
      expect(await t.card.getAttribute("data-slot")).toBe("item");
      expect(t.sent).toEqual([]);
    } finally {
      await t.close();
    }
  }, 30000);

  test("Accept saves what the card shows, then Undo takes it back", async () => {
    const t = await mount(width, trip);
    expect(await t.title()).toBe("Trip");
    const words = await t.card.innerText();
    expect(words).toContain(range);
    expect(words).not.toContain("Preview");
    expect(words).toContain("Not saved yet");
    expect(await t.buttons()).toEqual(["Accept", "Edit", "Reject"]);
    expect(t.sent).toEqual([]);

    await t.click("Accept");
    await t.status("accepted");
    expect(t.sent).toEqual([{ op: "proposals.accept", id: trip.id }]);
    expect(await t.runs()).toEqual(["done"]);
    expect(await t.card.locator("output").textContent()).toBe("Saved");
    expect(await t.card.innerText()).toContain(range);
    expect(await t.buttons()).toEqual(["Undo"]);

    await t.click("Undo");
    await t.status("undone");
    expect(t.sent.slice(1)).toEqual([{ op: "proposals.undo", id: trip.id }]);
    expect(await t.card.locator("output").textContent()).toBe("Undone. It is not saved.");
    expect(await t.buttons()).toEqual([]);
    expect(await t.runs()).toEqual(["done", "done"]);
    expect(await t.changes()).toEqual([["accepted", trip.id], ["undone", null]]);
    await t.close();
  }, 30000);

  test("Edit then save sends the new title and the same instants", async () => {
    const t = await mount(width, trip);
    await t.click("Edit");
    expect(await t.buttons()).toEqual(["Cancel", "Save and accept"]);
    await t.card.getByLabel("Title", { exact: true }).fill("Trip north");
    await t.click("Save and accept");
    await t.status("accepted");
    expect(t.sent).toEqual([
      {
        op: "proposals.accept",
        id: trip.id,
        payload: { title: "Trip north", startsAtMs: starts, endsAtMs: ends },
      },
    ]);
    expect(await t.title()).toBe("Trip north");
    expect(await t.card.innerText()).toContain(range);
    expect(await t.card.locator("form").count()).toBe(0);
    expect(await t.buttons()).toEqual(["Undo"]);
    await t.close();
  }, 30000);

  test("Cancel sends nothing, and Reject saves nothing", async () => {
    const t = await mount(width, trip);
    await t.click("Edit");
    await t.card.getByLabel("Title", { exact: true }).fill("Not this");
    await t.click("Cancel");
    expect(await t.title()).toBe("Trip");
    expect(t.sent).toEqual([]);
    await t.click("Reject");
    await t.status("rejected");
    expect(t.sent).toEqual([{ op: "proposals.reject", id: trip.id }]);
    expect(await t.card.locator("output").textContent()).toBe("Not saved");
    expect(await t.buttons()).toEqual([]);
    expect(await t.changes()).toEqual([["rejected", null]]);
    await t.close();
  }, 30000);

  test("a stale edit keeps the form open with the typed title", async () => {
    const t = await mount(width, trip);
    try {
      await t.click("Edit");
      const title = t.card.getByLabel("Title", { exact: true });
      await title.fill("Trip west");
      t.refuse("stale");
      await t.click("Save and accept");
      await t.page.waitForFunction(() => (window as unknown as { runs: string[] }).runs.length === 1);
      expect(await t.runs()).toEqual(["stale"]);
      expect(t.sent).toEqual([
        {
          op: "proposals.accept",
          id: trip.id,
          payload: { title: "Trip west", startsAtMs: starts, endsAtMs: ends },
        },
      ]);
      expect(await t.changes()).toEqual([]);
      expect(await title.isVisible()).toBe(true);
      expect(await title.inputValue()).toBe("Trip west");
      expect(await t.buttons()).toEqual(["Cancel", "Save and accept"]);
    } finally {
      await t.close();
    }
  }, 30000);

  test("a refused Accept leaves the proposal waiting", async () => {
    const t = await mount(width, trip);
    t.refuse("stale");
    await t.click("Accept");
    await t.page.waitForFunction(() => (window as unknown as { runs: string[] }).runs.length === 1);
    expect(await t.runs()).toEqual(["stale"]);
    expect(await t.card.getAttribute("data-status")).toBe("pending");
    expect(await t.buttons()).toEqual(["Accept", "Edit", "Reject"]);
    expect(await t.changes()).toEqual([]);
    await t.close();
  }, 30000);
});
