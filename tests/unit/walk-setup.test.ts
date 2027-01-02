import { InjectedFailures, pageRecorder } from "../../scripts/walk/injected-failures";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { BrowserContext, Page } from "@playwright/test";
import type { AreaStep } from "../../scripts/tempo-walk";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { when } from "../../apps/web/lib/updates/words";
import { daily } from "../../scripts/walk/daily-driver";
import { steps as pages } from "../../scripts/walk/pages";
import { steps as reach } from "../../scripts/walk/reach";
import { steps as today } from "../../scripts/walk/today";

const source = (file: string) => readFileSync(join(import.meta.dir, "../../scripts", file), "utf8");
const runner = source("tempo-walk.ts");
const js = (text: string) => new Bun.Transpiler({ loader: "ts" }).transformSync(text);
const sliceBlock = runner.match(/if \(process.env.TEMPO_WALK_SLICE\) \{[\s\S]*?^}/m)![0];

test("a slice brings along earlier dependencies of the same area, in order", () => {
  const steps = ["one", "two", "three", "four", "five", "six"].map((name, i, all) => ({
    area: i ? "capture" : "jobs", label: (i ? "capture" : "jobs") + ": " + name,
    step: { name, needs: i === 2 || i === 3 ? [all[i - 1]] : [] },
  }));
  const slice = new Function("areaSteps", "process", "wanted", js(sliceBlock));
  const select = (part: string) => {
    const picked = [...steps];
    slice(picked, { env: { TEMPO_WALK_SLICE: part } }, ["capture", "jobs"]);
    return picked.map(({ step }) => step.name);
  };
  expect(select("2/3")).toEqual(["two", "three", "four"]);
  expect(select("3/3")).toEqual(["five", "six"]);
});

test("only the pending page's expected 404 and corresponding resource error are quiet", () => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const seen: string[] = [];
  const page = { on: (name: string, handler: () => void) => { handlers[name] = handler; }, url: () => url };
  const url = "https://example.invalid/chat";
  const faults = new InjectedFailures();
  const tab = page as unknown as Page;
  pageRecorder(s => seen.push(s), () => faults).watch(tab);
  faults.expectNavigation(tab, url, 404);
  const response = (status: number, path = url) => {
    const request = { method: () => "GET", url: () => path, isNavigationRequest: () => true, frame: () => ({ page: () => page }) };
    handlers.request(request);
    handlers.response({ status: () => status, url: () => path, request: () => request });
  };
  response(404);
  handlers.console({ type: () => "error", text: () => "Failed to load resource: the server responded with a status of 404", location: () => ({ url }) });
  expect(seen).toEqual([]);
  response(500);
  response(404, url + "/unexpected");
  response(404);
  handlers.pageerror({});
  handlers.requestfailed({ url: () => url, failure: () => null });
  expect(seen).toHaveLength(5);
});

test("standalone sign-in checks age between email and requesting a code", () => {
  const code = source("walk/keys.ts").split("const signIn: AreaStep")[1];
  expect(code).toMatch(/fill\(user.email\);\s*await page.locator\("#age-statement"\).check\(\);\s*await button\("Request sign-in code"\)/);
});

test("project screenshots default to the local report directory", () => {
  const code = source("walk/projects.ts").match(/^const pictures = .*;$/m)![0];
  const pictures = new Function("process", "join", code + "return pictures;");
  expect(pictures({ env: {} }, join)).toBe(join("playwright-report", "projects"));
  expect(pictures({ env: { TEMPO_PROJECT_PICTURES: "out" } }, join)).toBe("out");
});

function selected(steps: AreaStep[], part: string) {
  const items = steps.map(step => ({ area: "area", label: "area: " + step.name, step }));
  new Function("areaSteps", "process", "wanted", js(sliceBlock))(items, { env: { TEMPO_WALK_SLICE: part } }, ["area"]);
  return items.map(({ step }) => step.name);
}

test("daily second half includes the clock and Studio tasks", () => {
  expect(selected(daily, "2/2").slice(0, 2)).toEqual([daily[0].name, daily[1].name]);
});

test("the undo step alone brings the clock and Studio tasks", () => {
  expect(selected(daily, "8/13")).toEqual([
    "save ten thoughts before deciding",
    "save a short plan with the remainder visible",
    "undo and drop through tomorrow and the coach",
  ]);
});

test("legacy Markdown brings the Garden page", () => {
  const part = pages.findIndex(step => step.name === "legacy Markdown") + 1;
  expect(selected(pages, part + "/" + pages.length)).toContain("blocks");
});

test("start opens the morning plan before snoozing", () => {
  expect(selected(reach, "4/21")).toContain("open the plan");
});

test("three small things has an accepted Sketch block", () => {
  expect(selected(today, "2/3")).toContain("drag and reload");
});

test("the Today details step adds an open task before visiting Today", () => {
  const step = source("walk/screens.ts").split('name:"words open task on Today"')[1].split('await w.flow("today")')[0];
  expect(step).toContain("await task(w,");
});

test("daily browser time matches the UTC plan clock", () => {
  const options = runner.split("const ctx = await browser.newContext(")[1].split(");")[0];
  const context = new Function("process", "width", "return " + options);
  expect(context({env:{TEMPO_DAILY_WALK:"1"}}, 390).timezoneId).toBe("UTC");
  expect(context({env:{}}, 390).timezoneId).toBeUndefined();
});

test("failed slow sort releases the split request and removes just its route", async () => {
  const code = source("walk/capture.ts").split('name: "typing during a slow sort')[1];
  const body = code.slice(code.indexOf("let release!"), code.indexOf("await fits(page)"));
  const run = new Function("page", "button", "card", js("async function check() {" + body + "} return check()"));
  type Handler = (route: unknown) => Promise<void>;
  let handler: Handler | undefined;
  let continued = false;
  const page = {
    route(path: string, fn: Handler) {
      handler = fn;
      void fn({ request: () => ({ postDataJSON: () => ({ op: "split" }) }), fallback: () => { continued = true; } });
    },
    unroute(path: string, fn: Handler) {
      expect(path).toBe("**/api/flow/capture");
      expect(fn).toBe(handler);
      handler = undefined;
    },
    locator() {},
  };
  await expect(run(page, () => ({ click() { throw Error("failed click"); } }), () => ({}))).rejects.toThrow("failed click");
  expect(continued).toBe(true);
  expect(handler).toBeUndefined();
});

test("habit layout uses system Chromium when present and falls back when absent", async () => {
  const call = source("walk/habits.ts").match(/const own = await (chromium.launch\(.*?\))\.catch/)![1];
  const launch = new Function("chromium", "Bun", "return " + call);
  for (const path of ["/bin/chromium", null]) {
    const options = await launch({ launch: (options: unknown) => options }, { which: () => path });
    expect(options?.executablePath).toBe(path ?? undefined);
  }
});

test("Working since matches the dated and relative start times", () => {
  const pattern = source("walk/updates.ts").match(/toContainText\((.*Working since.*)\);/)![1];
  const expected = new Function("return " + pattern)();
  const start = Number(source("walk/updates.ts").match(/const START = (\d+)/)![1]);
  for (const day of ["2027-01-16", "2027-01-17", "2027-01-18", "2028-01-16"]) {
    expect("Working since " + when(start, calendar("UTC"), day)).toMatch(expected);
  }
  expect("Working since tomorrow").not.toMatch(expected);
});

test("only injected failures and their resource errors are quiet during their step", async () => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const seen: string[] = [];
  const url = "https://example.invalid/tasks?id=1";
  const page = { on: (name: string, handler: () => void) => { handlers[name] = handler; }, url: () => url };
  const faults = new InjectedFailures();
  let active: InjectedFailures | undefined = faults;
  pageRecorder(s => seen.push(s), () => active)
    .watch(page as unknown as Page);
  const request = { url: () => url, failure: () => ({ errorText: "net::ERR_FAILED" }), frame: () => ({ page: () => page }) };
  const route = { request: () => request, fulfill() {}, abort() {} } as unknown as import("@playwright/test").Route;
  const response = (status: number, req = request) => ({ status: () => status, url: () => url, request: () => req });
  const resource = (text: string) => handlers.console({ type: () => "error", text: () => "Failed to load resource: " + text, location: () => ({ url }) });
  await faults.failRoute(route, { status: 503 });
  handlers.response(response(500));
  handlers.response(response(503, { ...request }));
  handlers.pageerror({});
  expect(seen).toHaveLength(3);
  handlers.response(response(503));
  resource("the server responded with a status of 503");
  await faults.failRoute(route, "failed");
  handlers.requestfailed(request);
  resource("net::ERR_FAILED");
  expect(seen).toHaveLength(3);
  handlers.response(response(503));
  handlers.requestfailed(request);
  resource("net::ERR_FAILED");
  expect(seen).toHaveLength(6);
  await faults.failRoute(route, "failed");
  active = undefined;
  handlers.requestfailed(request);
  expect(seen).toHaveLength(7);
  expect(seen.join(" ")).not.toContain("?id=");
});

test("area-only walks report diagnostics before returning", async () => {
  const branch = runner.slice(runner.indexOf("if (wanted.length) {\n\t\tawait runAreas"), runner.indexOf('await step("add task"'));
  const close = runner.match(/async function finishWalk\(\) \{[\s\S]*?\n\t\}/)?.[0] ?? "";
  const run = new Function("wanted", "page", "runAreas", "diagnostics", "report", "prefix", "start",
    js("async function areaOnly() {" + close + "\n" + branch + "} return areaOnly()"));
  const events: string[] = [];
  const reports = new Map<string,string>();
  await run(["tasks"], { context: () => ({ close() {} }) }, () => events.push("page error"), events, reports.set.bind(reports), "390 ", 0);
  expect(reports.get("390 diagnostics")).toMatch(/^FAIL/);
});

test("new tabs record faults and consume only one matching failure per step", async () => {
  const { EventEmitter } = await import("node:events");
  const seen: string[] = [];
  let faults = new InjectedFailures();
  const recorder = pageRecorder(event => seen.push(event), () => faults);
  class TestContext extends EventEmitter {
    async newPage() {
      const tab = Object.assign(new EventEmitter(), { url: () => "https://example.invalid/coach" });
      this.emit("page", tab);
      return tab;
    }
  }
  const context = new TestContext();
  const ctx = context as unknown as BrowserContext;
  await recorder.newPage(ctx);
  const tab = await recorder.newPage(ctx) as Page & InstanceType<typeof EventEmitter>;
  const path = "/api/auth/insforge/refresh";
  const send = (method: string, urlPath: string, status: number, target = tab, op?: string) => {
    const url = () => "https://example.invalid" + urlPath + "?private=1";
    const request = { method: () => method, url, postDataJSON: () => ({ op }), frame: () => ({ page: () => target }) };
    target.emit("request", request);
    target.emit("response", { status: () => status, url, request: () => request });
    target.emit("console", { type: () => "error", location: () => ({ url: url() }),
      text: () => "Failed to load resource: the server responded with a status of " + status });
  };
  faults.expectFailure(tab, "POST", path, 403);
  send("GET", path, 403);
  send("POST", "/other", 403);
  send("POST", path, 403, await context.newPage() as unknown as typeof tab);
  expect(seen).toHaveLength(6);
  send("POST", path, 403);
  expect(seen).toHaveLength(6);
  send("POST", path, 403);
  expect(seen.slice(6)).toEqual(["403 " + path, "console " + path + " status of 403"]);
  faults.expectFailure(tab, "POST", path, 403);
  send("POST", path, 500);
  tab.emit("requestfailed", { url: tab.url, failure: () => ({ errorText: "net::ERR_FAILED" }) });
  tab.emit("console", { type: () => "error", location: () => ({ url: tab.url() }), text: () => "ordinary error" });
  tab.emit("pageerror", new Error("broken"));
  expect(seen.slice(8)).toEqual([
    "500 " + path, "console " + path + " status of 500",
    "failed /coach net::ERR_FAILED", "console /coach error", "page error /coach",
  ]);
  send("POST", path, 403);
  expect(seen).toHaveLength(13);
  faults.expectFailure(tab, "POST", path, 403);
  faults = new InjectedFailures();
  send("POST", path, 403);
  expect(seen).toHaveLength(15);
  const cancel = faults.expectFailure(tab, "POST", "/api/flow/today", 409, "move");
  send("POST", "/api/flow/today", 409, tab, "other");
  expect(seen).toHaveLength(17);
  send("POST", "/api/flow/today", 409, tab, "move");
  expect(seen).toHaveLength(17);
  cancel();
  faults.expectFailure(tab, "POST", path, 403)();
  send("POST", path, 403);
  expect(seen).toHaveLength(19);
  expect(seen.join(" ")).not.toContain("private");
});
