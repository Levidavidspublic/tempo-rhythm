import { chromium } from "@playwright/test";
import { expect, test } from "bun:test";
import { resolve } from "node:path";

test("the agent control keeps later edits and charts only finite numeric rows", async () => {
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
    await page.addScriptTag({ content: bundle.stdout.toString() });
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
