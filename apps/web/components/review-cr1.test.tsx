import { spawnSync } from "bun";
import { beforeAll, afterAll, expect, test } from "bun:test";
import type { Browser } from "@playwright/test";
import { launchChrome } from "../../../tests/unit/launch-chrome";
import { moveTodayItem } from "./flow/Today";
import { createFlow } from "../../../packages/core";

let browser: Browser;
let script: string;

beforeAll(async () => {
  // Keep the virtual entry out of the other browser builds in this Bun process.
  const bundle = spawnSync([process.execPath, "-e", `
    const source = await Bun.stdin.text();
    const result = await Bun.build({
      entrypoints: ["./review-cr1.test.tsx"], target: "browser", format: "iife",
      define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
      plugins: [{
        name: "component fixture",
        setup(build) {
          build.onLoad({ filter: /review-cr1[.]test[.]tsx$/ }, () => ({ loader: "tsx", contents: source }));
        },
      }],
    });
    await Bun.write(Bun.stdout, result.outputs[0]);
  `], {
    cwd: import.meta.dir,
    stdin: Buffer.from(`
      import { createRoot } from "react-dom/client";
      import { Context } from "./flow/ui";
      import { LocaleProvider } from "./providers/LocaleProvider";
      import { RoomScreen } from "./rooms/RoomView";
      import { RoomComposer } from "./rooms/RoomComposer";
      import { Notifications } from "./flow/Reach";
      import { Prose, Drafts, openDrafts } from "./flow/Pages";
      import { Planner } from "./calendar/Planner";
      import { calendar } from "../lib/insforge/flow/dates";
      import { mountPage } from "./flow/editor/page-editor";
      const day = "2026-01-03";
      const view = { day, cal: calendar("UTC"), prefs: {}, mock: true,
        rows: { notifications: [], calendar_events: [], time_blocks: [], tasks: [] }, client: { list: async () => [] } };
      const root = createRoot(document.querySelector("main"));
      window.show = (screen) => {
        const screens = {
          links: <Prose body="[docs](https://example.com) [note](/notes/gone)" />,
          inbox: <Notifications />,
          room: <RoomScreen id="test" />,
          composer: <RoomComposer agents={[]} initialValue="First"
            onSend={() => new Promise(resolve => window.finish = resolve)} />,
        };
        root.render(<LocaleProvider><Context.Provider value={{ ...view, mock: false }}>
          {screens[screen]}
        </Context.Provider></LocaleProvider>);
      };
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
    `),
  });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  browser = await launchChrome({});
}, 30000);
afterAll(async () => browser?.close());

async function fixture() {
  const page = await browser.newPage();
  page.on("pageerror", error => console.error(error.stack));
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
    expect(await page.evaluate<string[]>("window.recovered")).toEqual(["Keep me"]);
    await page.getByRole("button", { name: "New", exact: true }).click();
    await page.getByRole("button", { name: "Add event" }).click();
    await page.getByText("Keep me").waitFor();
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

test("links keep their labels on screens without notes", async () => {
  const page = await fixture();
  try {
    await page.evaluate('show("links")');
    await page.getByText("docs note").waitFor();
  } finally {
    await page.close();
  }
});

test("inbox refresh makes a newly sent evening message actionable", async () => {
  const page = await fixture();
  try {
    const start = Date.parse("2026-01-03T19:00:00Z");
    await page.clock.install({ time: start });
    const inbox = { sent: false };
    await page.route("**/api/flow/reach", route => route.fulfill({ json: {
      settings: { timezone: "UTC", eveningAt: "18:00", morningAt: "08:00", maxPerDay: 3 },
      items: inbox.sent ? [{ id: "1", kind: "evening", state: "sent", sentAt: start + 30000, body: "Wrap up" }] : [],
    } }));
    await page.evaluate('show("inbox")');
    await page.locator(".reach[data-loaded]").waitFor({ state: "attached" });
    inbox.sent = true;
    await page.clock.fastForward(60000);
    await page.getByText("Wrap up").waitFor();
    await page.getByText("Skip this one").waitFor();
  } finally {
    await page.close();
  }
}, 10000);

test("composer retains edits made while send is pending", async () => {
  const page = await fixture();
  try {
    await page.evaluate('show("composer")');
    const field = page.locator("textarea");
    await field.press("Enter");
    await page.waitForFunction("!!window.finish");
    await field.fill("Second");
    await page.evaluate("window.finish(true)");
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await field.inputValue()).toBe("Second");
  } finally {
    await page.close();
  }
});

test("slow room poll can finish after the next tick", async () => {
  const page = await fixture();
  try {
    await page.clock.install();
    let loads = 0;
    const pending = Promise.withResolvers<void>();
    await page.route("**/api/rooms", async route => {
      if (route.request().postDataJSON().op !== "get") return route.fulfill({ json: {} });
      const n = ++loads;
      if (n > 1) await pending.promise;
      await route.fulfill({ json: {
        room: { id: "test", title: "Test" },
        agents: [{ handle: "sam", display_name: "Sam", status: n === 2 ? "idle" : "working" }],
      } });
    });
    await page.evaluate('show("room")');
    await page.locator('[data-status="working"]').waitFor();
    const poll = page.waitForRequest(r => r.url().endsWith("/rooms") && r.postDataJSON().op === "get");
    await page.clock.fastForward(2100);
    await poll;
    await page.clock.fastForward(2100);
    pending.resolve();
    await page.locator('[data-status="idle"]').waitFor();
    expect(loads).toBe(2);
  } finally {
    await page.close();
  }
}, 10000);
