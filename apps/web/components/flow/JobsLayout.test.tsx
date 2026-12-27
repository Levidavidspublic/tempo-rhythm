import { chromium } from "@playwright/test";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { AgentRows } from "./AgentMap";
import { JobTeam } from "./JobTeam";
import { JobSteps } from "./Jobs";
import { Context, type View } from "./ui";

const plan = ["Read notes", "Choose seeds", "Check dates", "List tools", "Write draft"];
const team = { id: "garden", goal: "Plan the garden", status: "running", version: 1, plan, completed: 2 } as const;

function work() {
  return renderToStaticMarkup(
    <Context.Provider value={{} as View}>
      <div className="jobs-layout">
        <div className="stack">
          <JobTeam
            job={team}
            jobs={["Finch", "River"].map((name, n) => ({
              ...team,
              id: name,
              parent: team.id,
              agent: { n, name, handle: name, role: "Planner" },
              asking: n === 1,
              asks: 3,
              status: n === 1 ? "paused" : "running",
            }))}
            act={() => {}}
          />
          <section className="job">
            <JobSteps plan={plan} completed={2} status="running" />
          </section>
        </div>
      </div>
      <div className="updates-layout">
        <section className="updates-now">
          <AgentRows agents={["needs_yes", "resting"].map((state) => ({
            who: { kind: "job", id: state, name: "River", handle: null },
            state: state === "needs_yes" ? "needs_yes" : "resting",
            doing: "שתילה".repeat(20),
            last: null,
            since: null,
            startedAt: null,
          }))} />
        </section>
      </div>
    </Context.Provider>
  );
}

test("decisions lead, history stays folded and long agent rows fit at larger sizes", async () => {
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync),
  });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.setContent(`<!doctype html><div class="tf" data-tempo-flow><main>
      <fieldset>${work()}</fieldset></main></div>`);
    await page.addStyleTag({ path: import.meta.dir + "/../../../../packages/ui/src/theme/tempo-flow-tokens.css" });
    for (const file of ["areas/jobs.css", "areas/updates.css", "flow.css"]) {
      await page.addStyleTag({ path: import.meta.dir + "/" + file });
    }
    await page.addStyleTag({ content: ".tf[data-tempo-flow]{display:block} *{box-sizing:border-box}" });
    expect(await page.locator(".team > li").first().getAttribute("aria-label")).toBe("River");
    expect(await page.locator("[aria-expanded=false]").count()).toBe(3);
    expect(await page.locator("fieldset").textContent()).not.toContain("Read notes");
    await page.keyboard.press("Tab");
    expect(await page.locator(":focus").textContent()).toBe("Yes, do this step");
    expect(await page.locator(":focus").evaluate(el => getComputedStyle(el).outlineStyle)).toBe("solid");
    for (const width of [390, 1280, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.locator(".tf").evaluate((el, large) => el.setAttribute("data-large", String(large)), width === 320);
      const sizes = await page.locator("button").evaluateAll(buttons =>
        buttons.map(button => button.getBoundingClientRect().height)
      );
      expect(sizes[0]).toBeGreaterThanOrEqual(60);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(48);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const size = (selector: string) => page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      expect(await size(".updates-open")).toBeGreaterThanOrEqual(17);
      expect(await size(".updates-row")).toBeGreaterThanOrEqual(19);
      expect(await size("[data-state=needs_yes] .updates-doing")).toBeGreaterThan(await size("[data-state=resting] .updates-doing"));
      expect(await size(".job > p")).toBeGreaterThan(await size(".job > ol li"));
    }
  } finally {
    await browser.close();
  }
}, 30000);
