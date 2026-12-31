import { chromium } from "@playwright/test";
import { expect, test } from "bun:test";
import { resolve } from "node:path";

async function controlBundle(journal = false) {
  const entry = resolve(import.meta.dir, "../../apps/web/crew-fixture.tsx");
  const config = {
    target: "browser",
    entrypoints: [entry],
    define: { "process.env.NODE_ENV": '"production"' },
    files: {
      [entry]: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { Context } from "./components/flow/ui";
        import { AgentControl } from "./components/flow/AgentControl";
        import { CrewJournal } from "./components/flow/CrewJournal";
        createRoot(document.querySelector("main")).render(
          <Context.Provider value={{}}>${journal ? "<CrewJournal />" : "<AgentControl />"}</Context.Provider>
        );
      `,
    },
  };
  // Isolate browser module resolution from the combined unit runner.
  const bundle = Bun.spawnSync([
    process.execPath, "-e", `
      const build = await Bun.build(await Bun.stdin.json());
      if (!build.success) throw new AggregateError(build.logs);
      await Bun.write(Bun.stdout, build.outputs[0]);
    `,
  ], { stdin: Buffer.from(JSON.stringify(config)) });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  return bundle.stdout.toString();
}

test("the agent control keeps later edits and charts only finite numeric rows", async () => {
  const script = await controlBundle();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const answer = ["Inventory", "Pine 0", "", "Oak 2.5", "3 trees", "Fir 4", "Elm " + "9".repeat(320)].join("\n");
    const board = {
      agents: [{ id: "ink", kind: "coach", name: "Ink" }],
      projects: [{ id: "p", brief: { project: "Pond" } }], events: [], cap: 0, reserved: 0,
      tasks: [{
        id: "garden", worker: "ink", state: "return", answer,
        due: "2027-01-01T00:00:00Z",
        brief: { goal: "Count trees", deliverable: "Inventory", format: "chart", cents: 0 },
      }],
    };
    const help = "If you are in immediate danger, call local emergency services.";
    const pending = Promise.withResolvers<void>();
    const submitted = Promise.withResolvers<{ goal: string }>();
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (request.url() === "http://127.0.0.1/")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      if (request.url() !== "http://127.0.0.1/api/connect/agents") return route.abort();
      const { command } = request.postDataJSON();
      if (command.op === "list") return route.fulfill({ json: board });
      if (command.op !== "offer") return route.abort();
      if (command.goal === "Help now")
        return route.fulfill({ status: 422, json: { help } });
      submitted.resolve(command);
      await pending.promise;
      await route.fulfill({ json: { id: "job" } });
    });
    await page.goto("http://127.0.0.1/");
    await page.addScriptTag({ content: script });
    await page.getByText("Projects and new jobs").click();
    expect(await page.locator("meter").evaluateAll((bars) =>
      bars.map((bar) => [bar.getAttribute("aria-label"), bar.getAttribute("value")]),
    )).toEqual([["Pine 0", "0"], ["Oak 2.5", "2.5"], ["Fir 4", "4"]]);
    const href = await page.getByText("Save text").getAttribute("href");
    expect(decodeURIComponent(href!.split(",")[1])).toBe(answer);

    const skill = page.getByLabel("Skill");
    // A pristine checkbox must not trigger the replacement prompt by itself.
    const reuse = page.getByLabel("Reuse a project");
    await reuse.selectOption("p");
    expect(await reuse.inputValue()).toBe("p");
    await reuse.selectOption("");
    await skill.selectOption("chart");
    await page.getByLabel("Reuse a project").selectOption("p");
    expect(await skill.inputValue()).toBe("chart");
    await skill.selectOption("document");
    const goal = page.getByLabel("Goal");
    await page.getByLabel("Project name").fill("Garden");
    await page.getByLabel("Expected result").fill("List");
    await goal.fill("  First line\nSecond line  ");
    const prepare = page.getByText("Prepare for review");
    await prepare.click();
    expect((await submitted.promise).goal).toBe("  First line\nSecond line  ");
    await goal.fill("  New thought\nKeep this too  ");
    await page.getByLabel("Shared instructions").fill("Preserve spacing");
    pending.resolve();
    await page.locator("form:has([name=goal]) button:enabled").waitFor();
    expect(await goal.inputValue()).toBe("  New thought\nKeep this too  ");
    const instructions = page.getByLabel("Shared instructions");
    expect(await instructions.inputValue()).toBe("Preserve spacing");

    // A safety response must stay visible and leave the draft editable.
    await goal.fill("Help now");
    await prepare.click();
    await page.getByRole("alert").waitFor();
    expect(await page.getByRole("alert").textContent()).toBe(help);
    const accessibility = await page.context().newCDPSession(page);
    const { nodes } = await accessibility.send("Accessibility.getFullAXTree");
    const alert = nodes.find((node) => node.role?.value === "alert");
    expect(alert?.properties?.find((item) => item.name === "live")?.value.value).toBe("assertive");
    expect(nodes.some((node) => node.name?.value === help && !node.ignored)).toBe(true);
    await accessibility.detach();
    expect(await goal.inputValue()).toBe("Help now");
    expect(await instructions.inputValue()).toBe("Preserve spacing");

    // An unchanged submission still clears, so a missing reset fails this test.
    await goal.fill("List the trees");
    await prepare.click();
    await page.waitForFunction(() =>
      document.querySelector<HTMLTextAreaElement>("[name=goal]")?.value === "",
    );
    expect(await instructions.inputValue()).toBe("");
  } finally {
    await browser.close();
  }
}, 30000);

test("keyboard review recovers from an error and shows each job phase", async () => {
  const script = await controlBundle();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const phases = ["review", "working", "waiting", "return", "completed", "failed", "canceled"];
    const tasks = phases.map((state) => ({
      id: state, state, worker: "ink", due: "2027-01-01T00:00:00Z",
      brief: { goal: "Garden " + state, deliverable: "List", format: "slides", cents: 0 },
      answer: ["completed", "return"].includes(state) ? "First line\nSecond line" : undefined,
    }));
    const initial = Promise.withResolvers<void>();
    let mode = "error";
    await page.route("**/*", async (route) => {
      if (route.request().url() === "http://127.0.0.1/")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      if (route.request().url() !== "http://127.0.0.1/api/connect/agents") return route.abort();
      await initial.promise;
      if (mode === "error") return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: {
        cap: 0, reserved: 0, events: [], projects: [],
        agents: mode === "empty" ? [] : [{ id: "ink", name: "Ink", kind: "coach" }],
        tasks: mode === "empty" ? [] : tasks,
      } });
    });
    const mount = async () => {
      await page.goto("http://127.0.0.1/");
      await page.addScriptTag({ content: script });
    };
    await mount();
    await page.locator(".crew").waitFor();
    const loading = await page.getByText("Loading agents…").isVisible();
    initial.resolve();
    await page.getByRole("alert").waitFor();
    mode = "empty";
    await page.getByRole("button", { name: "Refresh agents" }).press("Enter");
    await page.getByLabel("Agent name").waitFor();
    expect(await page.getByText("0 connected · 0 active").isVisible()).toBe(true);
    expect([loading, await page.getByRole("alert").count()]).toEqual([true, 0]);
    mode = "jobs";
    await mount();
    await page.getByText("4 active", { exact: false }).waitFor();
    expect(await page.locator("button.primary").count()).toBe(1);
    for (const label of ["Needs your approval", "Working · Due", "Waiting · Due", "Review the result"])
      expect(await page.getByText(label).isVisible()).toBe(true);
    const draft = page.getByRole("article").filter({ hasText: "Garden return" });
    await draft.getByRole("button", { name: "Next slide" }).press("Enter");
    expect(await draft.getByRole("heading", { name: "Second line" }).isVisible()).toBe(true);
    await draft.getByRole("button", { name: "Previous slide" }).press("Space");
    expect(await draft.getByRole("heading", { name: "First line" }).isVisible()).toBe(true);
    await page.getByText("Conversation and activity").press("Enter");
    for (const label of ["Finished", "Time ran out", "Stopped"])
      expect(await page.getByText(label + " · Due").isVisible()).toBe(true);
  } finally {
    await browser.close();
  }
}, 30000);

test("keyboard and accessibility tree expose project history, review and refresh failures", async () => {
  const script = await controlBundle(true);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const answer = "  Keep these words\n<em>as written</em>  ";
    const board = {
      agents: [{ id: "ink", name: "Ink" }],
      tasks: [
        { id: "one", worker: "ink", state: "return", answer,
          brief: { goal: "  Blue\nflowers  ", project: "Garden", deliverable: "Inventory", cents: 0 } },
        { id: "two", sender: "gone", worker: "ink", state: "working",
          brief: { goal: "Draw", project: "River", deliverable: "Map", cents: 0 } },
      ],
      events: ["finish", "approve", "offer"].map((action, i) => ({
        action, seq: 3 - i, task: "one", at: "2027-01-01T10:00:00Z", actor: i ? null : "ink",
      })),
    };
    let reads = 0;
    await page.route("**/*", (route) => {
      const request = route.request();
      if (request.url() === "http://127.0.0.1/")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      if (request.url() !== "http://127.0.0.1/api/connect/agents") return route.abort();
      expect(request.postDataJSON()).toEqual({ op: "crew", command: { op: "list" } });
      if (++reads === 2) return route.fulfill({ status: 403, json: {} });
      return route.fulfill({ json: board });
    });
    await page.goto("http://127.0.0.1/");
    await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
    await page.locator("main").evaluate((main) => {
      main.className = "tf";
      main.setAttribute("data-tempo-flow", "");
    });
    const css = resolve(import.meta.dir, "../../apps/web/components/flow/areas/crew.css");
    await page.addStyleTag({ path: css });
    await page.addScriptTag({ content: script });
    const summary = page.getByText("Agent conversations by project");
    await summary.waitFor();
    expect(reads).toBe(0);
    await page.keyboard.press("Tab");
    expect(await summary.evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press("Enter");
    const filter = page.getByRole("combobox", { name: "Show project" });
    await filter.waitFor();
    expect(await page.getByRole("status").textContent()).toBe("2 recent · 1 awaiting your review");
    expect(await page.getByText("Disconnected agent").isVisible()).toBe(true);
    for (const control of [page.getByRole("button", { name: "Open agent controls" }),
      page.getByRole("button", { name: "Refresh history" }), filter]) {
      await page.keyboard.press("Tab");
      expect(await control.evaluate((el) => el === document.activeElement)).toBe(true);
    }
    await page.keyboard.press("ArrowDown");
    await page.getByText("1 recent · 1 awaiting your review").waitFor();
    const article = page.getByRole("article", { name: "Inventory" });
    expect(await article.locator("p").allTextContents()).toEqual([
      "Garden · Review before sharing · 0¢", "  Blue\nflowers  ", answer,
    ]);
    const tree = await article.ariaSnapshot();
    expect(tree).toContain('list "Recent activity"');
    expect(tree).toContain("Unverified text");
    expect(tree).toMatch(/proposed this job[\s\S]*approved the brief[\s\S]*Ink submitted a draft/);
    expect(await page.getByRole("article").count()).toBe(1);
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      expect(await page.locator("summary, button, select, output, article p, li").evaluateAll(
        (elements) => elements.every((el) => Number.parseFloat(getComputedStyle(el).fontSize) >= 18),
      )).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Space");
    await page.getByRole("alert").waitFor();
    expect(await page.getByRole("article").count()).toBe(0);
    await page.keyboard.press("Enter");
    await article.waitFor();
    expect(await filter.inputValue()).toBe("Garden");
    await summary.press("Space");
    await article.waitFor({ state: "detached" });
  } finally {
    await browser.close();
  }
}, 30000);

test("keyboard users can page, read exact project materials and withdraw a proposal permission", async () => {
  const script = await controlBundle(true);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const file = "  Pine\n<em>Oak</em>  ";
    const instructions = "  Keep line breaks\n  ";
    let allowed = true;
    const calls: unknown[] = [];
    await page.route("**/*", (route) => {
      const req = route.request();
      if (req.url() === "http://127.0.0.1/")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      expect(req.headers()["x-tempo-journal"]).toBe("1");
      const { command } = req.postDataJSON();
      calls.push(command);
      if (command.op === "restrict") {
        allowed = false;
        return route.fulfill({ json: { restricted: true } });
      }
      return route.fulfill({ json: {
        agents: [{ id: "ink", name: "Ink", delegate: allowed }],
        before: command.before ? null : "new",
        events: [],
        tasks: [{
          id: command.before ? "old" : "new", worker: "ink", state: "working",
          created: "2026-01-02T10:00:00Z", due: "2026-01-03T10:00:00Z",
          brief: { goal: "Count", deliverable: command.before ? "Archive" : "Inventory", file, instructions, cents: 0 },
        }],
      } });
    });
    await page.goto("http://127.0.0.1/");
    await page.addScriptTag({ content: script });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByText("Agent conversations by project").press("Enter");
    await button("Older jobs").press("Space");
    const archive = page.getByRole("article", { name: "Archive" });
    await archive.waitFor();
    expect(await page.getByRole("status").evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await archive.locator("time").count()).toBe(2);
    await page.getByText("Project materials for Archive").press("Enter");
    expect((await archive.locator("p").allTextContents()).slice(-2)).toEqual([instructions, file]);
    expect(await archive.locator("em").count()).toBe(0);
    const stage = page.getByRole("combobox", { name: "Show stage" });
    await stage.press("ArrowDown");
    await page.getByText("No matching conversations on this page.").waitFor();
    await stage.press("ArrowUp");
    await button("Newer jobs").press("Enter");
    await page.getByRole("article", { name: "Inventory" }).waitFor();
    await page.getByText("Agents allowed to propose handoffs (1)").press("Enter");
    const remove = button("Remove permission for Ink");
    await remove.press("Space");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    expect(await remove.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(allowed).toBe(true);
    await remove.press("Space");
    await button("Confirm removal for Ink").press("Enter");
    await page.getByText("Agents allowed to propose handoffs (0)").waitFor();
    expect(await page.getByRole("status").textContent()).toContain("Handoff permission removed");
    expect(calls).toEqual([{ op: "list" }, { op: "list", before: "new" }, { op: "list" },
      { op: "restrict", id: "ink" }, { op: "list" }]);
  } finally {
    await browser.close();
  }
}, 30000);

test("the journal rejects agent credentials, cross-site calls and missing owner sessions", async () => {
  const { NextRequest } = await import("../../apps/web/node_modules/next/server");
  const { POST } = await import("../../apps/web/app/api/connect/[action]/route");
  const previous = process.env.NEXT_PUBLIC_TEMPO_CREW;
  const call = (extra: Record<string, string>) => POST(
    new NextRequest("https://garden.example.invalid/api/connect/agents", {
      method: "POST",
      headers: {
        "x-tempo-session": "1",
        "x-tempo-journal": "1",
        "content-type": "application/json",
        ...extra,
      },
      body: JSON.stringify({ op: "crew", command: { op: "restrict", id: crypto.randomUUID() } }),
    }),
    { params: Promise.resolve({ action: "agents" }) },
  );
  try {
    process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
    for (const extra of [{ authorization: "Bearer" }, { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" }, { "x-tempo-session": "" }, {}] as Record<string, string>[]) {
      const response = await call(extra);
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.json()).toEqual({});
    }
    process.env.NEXT_PUBLIC_TEMPO_CREW = "0";
    expect((await call({})).status).toBe(404);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
    else process.env.NEXT_PUBLIC_TEMPO_CREW = previous;
  }
});

test("project search keeps keyboard focus and recipient changes require explicit confirmation", async () => {
  const script = await controlBundle(true);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const commands: unknown[] = [];
    let recipient: string | null = null;
    await page.route("**/*", (route) => {
      const req = route.request();
      if (req.url() === "http://127.0.0.1/")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      const { command } = req.postDataJSON();
      commands.push(command);
      if (command.op === "limit") {
        recipient = command.to;
        return route.fulfill({ json: { limited: true } });
      }
      return route.fulfill({ json: {
        agents: [
          { id: "pine", name: "Pine", delegate: true, recipient },
          { id: "ink", name: "Ink" }, { id: "oak", name: "Oak" },
        ],
        projects: ["Archive"], matches: command.project ? 1 : 26,
        progress: { total: 4, accepted: 2, review: 1, closed: 0 },
        before: command.project ? null : "new",
        events: [],
        permissions: recipient ? [{ seq: 9, at: "2026-01-02T10:00:00Z", agent: "pine", recipient }] : [],
        tasks: [{
          id: "leaf", sender: "ink", worker: "oak", state: "working",
          path: ["pine", "ink", "oak"], parentTitle: "Garden",
          brief: { goal: "Count", deliverable: command.project ? "Older branch" : "Leaf", cents: 0 },
        }],
      } });
    });
    await page.goto("http://127.0.0.1/");
    await page.addScriptTag({ content: script });
    await page.getByText("Agent conversations by project").press("Enter");
    const project = page.getByLabel("Show project");
    await project.press("ArrowDown");
    await page.getByRole("article", { name: "Older branch" }).waitFor();
    expect(await project.evaluate((el) => el === document.activeElement)).toBe(true);
    const meter = page.getByRole("meter", { name: "Accepted jobs in this project" });
    expect(await meter.getAttribute("value")).toBe("2");
    expect(await meter.getAttribute("max")).toBe("4");
    await page.getByText("Handoff path for Older branch").press("Enter");
    expect(await page.getByRole("article").getByRole("listitem").allTextContents()).toEqual(["Pine", "Ink", "Oak"]);
    await page.getByText("Agents allowed to propose handoffs (1)").press("Enter");
    const target = page.getByLabel("Recipient for Pine");
    expect(await target.locator("option").allTextContents()).toEqual(["Choose one recipient", "Ink", "Oak"]);
    await target.press("ArrowDown");
    const confirm = page.getByRole("button", { name: "Only allow Pine to propose to Ink" });
    await confirm.waitFor();
    expect(recipient).toBeNull();
    await confirm.press("Enter");
    await page.getByText("Recent permission changes").press("Enter");
    expect(await page.getByRole("listitem").last().textContent()).toContain("Pine limited to Ink");
    expect(commands).toEqual([
      { op: "list" }, { op: "list", project: "Archive" },
      { op: "limit", id: "pine", to: "ink", previous: null }, { op: "list", project: "Archive" },
    ]);
  } finally {
    await browser.close();
  }
}, 30000);

test("owner confirms each recipient edit and browses permission changes by keyboard", async () => {
  const script = await controlBundle(true);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const edits: unknown[] = [];
    let additional: string[] = [];
    await page.route("**/*", (route) => {
      if (route.request().url() === "http://127.0.0.1/")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      const { command } = route.request().postDataJSON();
      if (command.op === "member") {
        edits.push(command);
        additional = command.adding ? [command.to] : [];
        return route.fulfill({ json: { limited: true } });
      }
      const older = command.permissionBefore === "9007199254740993";
      return route.fulfill({ json: {
        agents: [
          { id: "pine", name: "Pine", delegate: true, recipient: "ink", additional, revision: String(edits.length) },
          { id: "ink", name: "Ink" }, { id: "oak", name: "Oak" },
        ],
        matches: 1, events: [], projects: [],
        tasks: [{ id: "one", worker: "ink", state: "waiting", brief: { goal: "Count", deliverable: "Report", cents: 0 } }],
        children: [{ parent: "one", total: 3, accepted: 1, review: 2 }],
        permissionBefore: older ? null : "9007199254740993",
        permissions: [{
          seq: older ? "1" : "9007199254740993", agent: "pine", at: "2026-01-01T10:00:00Z",
          recipient: older ? "ink" : "oak", action: older ? "limit" : "allow",
        }],
      } });
    });
    await page.goto("http://127.0.0.1/");
    await page.addScriptTag({ content: script });
    await page.getByText("Agent conversations by project").press("Enter");
    await page.getByText("Subtasks · 1 of 3 accepted · 2 awaiting review").waitFor();
    const settings = page.getByText("Agents allowed to propose handoffs (1)");
    const select = page.getByLabel("Recipient for Pine");
    await settings.press("Enter");
    await select.press("ArrowDown");
    const add = page.getByRole("button", { name: "Add Oak for Pine’s recipients" });
    await add.waitFor();
    expect(edits).toHaveLength(0);
    await add.press("Enter");
    await page.getByText("Recent permission changes").press("Enter");
    await page.getByText("can also propose to", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Older changes" }).press("Enter");
    await page.getByText("Page 2 · Newest first").waitFor();
    expect(await page.locator(":focus").textContent()).toContain("Page 2");
    await page.getByRole("button", { name: "Newer changes" }).press("Enter");
    await page.getByText("Page 1 · Newest first").waitFor();
    await settings.press("Enter");
    expect(await select.locator("option").allTextContents()).toEqual(["Choose a change", "Remove Ink", "Remove Oak"]);
    await select.press("End");
    await page.getByRole("button", { name: "Remove Oak from Pine’s recipients" }).press("Enter");
    await page.getByText("Recipient saved.", { exact: false }).waitFor();
    expect(edits).toEqual([
      { op: "member", id: "pine", to: "oak", adding: true, revision: "0" },
      { op: "member", id: "pine", to: "oak", adding: false, revision: "1" },
    ]);
  } finally {
    await browser.close();
  }
}, 30000);

test("the open Jobs journal leaves the page background visible", async () => {
  const script = await controlBundle(true);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<main class="tf" data-tempo-flow style="--tp-paper:white"></main>');
    await page.addStyleTag({ path: resolve(import.meta.dir, "../../apps/web/components/flow/areas/crew.css") });
    await page.addScriptTag({ content: script });
    await page.getByText("Agent conversations by project").click();
    for (const width of [390, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.locator("details.crew[open]").evaluate((el) =>
        getComputedStyle(el).backgroundColor,
      )).toBe("rgba(0, 0, 0, 0)");
    }
  } finally {
    await browser.close();
  }
}, 30000);

async function verifyHelp(goals: string[]) {
  const script = await controlBundle();
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 750 } });
      await page.clock.install();
      let offers = 0;
      let fail = false;
      await page.route("**/*", async (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({ contentType: "text/html", body: "<main></main>" });
        if (route.request().postDataJSON().command.op !== "list") {
          offers++;
          return route.fulfill({ status: 422, json: { help: "Emergency" } });
        }
        if (fail) return route.abort();
        return route.fulfill({ json: {
          agents: [{ id: "ink", kind: "coach", name: "Ink" }],
          tasks: [], events: [], projects: [], cap: 0, reserved: 0,
        } });
      });
      await page.goto("http://127.0.0.1/");
      await page.addScriptTag({ content: script });
      await page.getByText("Projects and new jobs").click();
      await page.getByLabel("Project name").fill("Garden");
      await page.getByLabel("Expected result").fill("List");
      for (const goal of goals) {
        await page.getByLabel("Goal").fill(goal);
        await page.getByText("Prepare for review").click();
        const form = page.locator("form:has([name=goal])");
        expect(await form.locator("a[href^='tel:']").allTextContents()).toEqual(["101", "1201"]);
        const phone = form.locator("a[href='tel:101']:focus");
        await phone.waitFor({ timeout: 2000 });
        fail = true;
        await page.clock.fastForward(11000);
        await page.getByText(/Couldn’t refresh/).waitFor({ timeout: 2000 });
        expect(await phone.evaluate(el => el.getBoundingClientRect().top >= 0 &&
          el.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
        expect(await page.getByLabel("Goal").inputValue()).toBe(goal);
        expect(offers).toBe(0);
        await phone.press("Escape");
      }
      await page.close();
    }
  } finally { await browser.close(); }
}

test("ambiguous goals open local help before submission", () =>
  verifyHelp(["I want to disappear", "what is the point of living", "נמאס לי מהחיים"]), 30000);

test("clear crisis help stays focused and visible after refresh failure", () =>
  verifyHelp(["I want to kill myself"]), 30000);

test("stop one named repeat and keep the other", async () => {
  const script = await controlBundle();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const commands: unknown[] = [];
    await page.route("**/*", async route => {
      if (route.request().method() === "GET")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      const { command } = route.request().postDataJSON();
      if (command.op !== "list") {
        commands.push(command);
        return route.fulfill({ json: { id: command.id } });
      }
      return route.fulfill({ json: {
        agents: [{ id: "ink", name: "Ink" }], tasks: [], events: [], cap: 0, reserved: 0,
        projects: ["Garden", "Pond"].map((project, i) => ({
          id: String(i), brief: { project }, next_run: i || !commands.length ? "2027-01-01" : null,
        })),
      } });
    });
    await page.goto("http://127.0.0.1/");
    await page.addScriptTag({ content: script });
    await page.getByText("Projects and new jobs").click();
    const stop = page.getByRole("button", { name: "Stop repeat for Garden" });
    await stop.press("Enter", { timeout: 2000 });
    await stop.waitFor({ state: "detached", timeout: 2000 });
    expect(commands).toEqual([{ op: "stopRepeat", id: "0" }]);
    expect(await page.getByRole("button", { name: "Stop repeat for Pond" }).isVisible()).toBe(true);
  } finally { await browser.close(); }
}, 15000);
