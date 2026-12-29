import { chromium } from "@playwright/test";
import { expect, test } from "bun:test";
import { resolve } from "node:path";

async function controlBundle() {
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
        createRoot(document.querySelector("main")).render(
          <Context.Provider value={{}}><AgentControl /></Context.Provider>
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
      projects: [], events: [], cap: 0, reserved: 0,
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
    let mode = "error";
    await page.route("**/*", (route) => {
      if (route.request().url() === "http://127.0.0.1/")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      if (route.request().url() !== "http://127.0.0.1/api/connect/agents") return route.abort();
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
    await page.getByRole("alert").waitFor();
    mode = "empty";
    await page.getByRole("button", { name: "Refresh agents" }).press("Enter");
    await page.getByLabel("Agent name").waitFor();
    expect(await page.getByText("0 connected · 0 active").isVisible()).toBe(true);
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
