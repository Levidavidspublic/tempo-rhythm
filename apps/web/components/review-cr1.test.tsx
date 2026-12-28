import { beforeAll, afterAll, expect, test } from "bun:test";
import type { Browser } from "@playwright/test";
import { launchChrome } from "../../../tests/unit/launch-chrome";
import { moveTodayItem } from "./flow/Today";
import { createFlow } from "../../../packages/core";

let browser: Browser;
let script: string;

beforeAll(async () => {
  const bundle = await Bun.build({
    entrypoints: [import.meta.path],
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "component fixture",
      setup(build) {
        build.onLoad({ filter: /review-cr1\.test\.tsx$/ }, () => ({
          loader: "tsx",
          contents: `
            import { createRoot } from "react-dom/client";
            import { Context } from "./flow/ui";
            import { Drafts, openDrafts } from "./flow/Pages";
            import { Planner } from "./calendar/Planner";
            import { calendar } from "../lib/insforge/flow/dates";
            import { mountPage } from "./flow/editor/page-editor";
            const day = "2026-01-03";
            const view = { day, cal: calendar("UTC"), prefs: {}, mock: true,
              rows: { calendar_events: [], time_blocks: [], tasks: [] }, client: { list: async () => [] } };
            const root = createRoot(document.querySelector("main"));
            window.planner = (seed) => {
              const drafts = openDrafts("test");
              window.recovered = [...drafts.pages.values()].map(d => d.title);
              if (seed) {
                drafts.pages.set("form:event:gone", { title: "Keep me", body: "", inline: "",
                  base: { title: "Old", body: "" }, fields: { start: day } });
                drafts.flush();
              }
              const EventEditor = ({ scope }) => <output>{drafts.pages.get("form:" + scope)?.title}</output>;
              root.render(<Context.Provider value={view}><Drafts.Provider value={drafts}>
                <Planner EventEditor={EventEditor} />
              </Drafts.Provider></Context.Provider>);
            };
            window.append = async (before, tail) => {
              const noop = () => {};
              const editor = await mountPage(before, document.querySelector("main"), noop, noop, noop);
              editor.load(before + "\\n" + tail, before);
            };
          `,
        }));
      },
    }],
  });
  script = await bundle.outputs[0].text();
  browser = await launchChrome({});
}, 30000);
afterAll(async () => browser?.close());

async function fixture() {
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  await page.route("http://localhost/**", route => route.fulfill({ contentType: "text/html", body: "<main></main>" }));
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: script });
  return page;
}

test("Tab storage retains a removed event edit after reloading the calendar", async () => {
  const page = await fixture();
  try {
    await page.evaluate("planner(true)");
    await page.getByText(/An event was removed/).waitFor();
    await page.reload();
    await page.addScriptTag({ content: script });
    await page.evaluate("planner(false)");
    expect(await page.evaluate("window.recovered")).toEqual(["Keep me"]);
  } finally {
    await page.close();
  }
}, 15000);

for (const [before, tail, selector, count] of [
  ["| A |\n| --- |\n| 1 |", "| 2 |", "tbody tr", 3],
  ["- one", "- two", "ul", 1],
  ["one", "two", ".ProseMirror > p", 1],
] as const) {
  test("appending a continuation preserves " + selector, async () => {
    const page = await fixture();
    try {
      await page.evaluate(`append(${JSON.stringify(before)}, ${JSON.stringify(tail)})`);
      expect(await page.locator(selector).count()).toBe(count);
      expect(await page.locator("main").innerText()).toContain(tail.includes("2") ? "2" : "two");
    } finally {
      await page.close();
    }
  });
}

test("dragging uses the refreshed block length with its refreshed version", async () => {
  const requests: unknown[] = [];
  const api = createFlow(async (_, init) => {
    requests.push(JSON.parse(init.body));
    return Response.json({});
  }, "UTC");
  const rows = [{ _id: "a", updatedAt: 2, startsAtMs: 10, endsAtMs: 100 }];
  await moveTodayItem(api, rows, { id: "a", title: "Read", kind: "block", start: 10, end: 70 }, 20);
  expect(requests).toEqual([{ op: "move", kind: "block", id: "a", version: 2, startsAtMs: 20, endsAtMs: 110 }]);
});
