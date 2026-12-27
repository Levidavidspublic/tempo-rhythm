import { chromium, expect as browserExpect } from "@playwright/test";
import { spawnSync, which } from "bun";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");
const css = read("areas/projects.css");

test("Tasks loads the project styles without styling Quick add on Today", () => {
  expect(read("Tasks.tsx")).toContain('import { ProjectsArea } from "../projects/Projects"');
  expect(read("../projects/Projects.tsx")).toContain('import "../flow/areas/projects.css"');
  const screens = [...css.matchAll(/\[data-screen="([a-z]+)"\]/g)].map((match) => match[1]);
  expect([...new Set(screens)].sort()).toEqual([
    "board", "checklists", "energy", "priority", "project", "projects", "tasks",
  ]);
  expect(css).not.toContain(".tf[data-tempo-flow] .quick-add");
});

test("project progress keeps one weight and the original track geometry", () => {
  expect(css).not.toContain("--tp-wood");
  expect(css).toMatch(/\[data-slot="progress"\]\s*\{[^}]*height: 0\.7rem;[^}]*var\(--tp-sunken\)/);
  expect(css).toMatch(/\[data-slot="progress-indicator"\]::after\s*\{[^}]*content: none/);
  expect(css).toMatch(/\.projects-wood-mark\s*\{[^}]*width: 1\.15rem;[^}]*height: 1\.3rem;[^}]*var\(--tp-accent\)/);
});

test("a narrow board reflows within its pane and keeps the drag handle", () => {
  expect(css).toMatch(/\.projects-board\s*\{[^}]*repeat\(auto-fit, minmax\(min\(100%,/);
  expect(css).toMatch(/\.projects-card-actions\s*\{[^}]*flex-wrap: wrap/);
  expect(css).toMatch(/\.projects-drag\s*\{[^}]*touch-action: none/);
});

test("the project list hands its one primary action to the form and takes it back on return", async () => {
  const bundle = spawnSync([
    process.execPath, "build", join(import.meta.dir, "review.fixture.tsx"),
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text",
  ]);
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  const browser = await chromium.launch({ executablePath: which("chromium") ?? undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route("**/*", (route) => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: "<body></body>" })
      : route.abort());
    await page.goto("http://localhost/projects");
    await page.addScriptTag({ content: bundle.stdout.toString() });
    await page.waitForFunction(() => window.reviewFixture);
    const openList = () => page.evaluate(() => window.reviewFixture.open("/projects"));
    const primary = page.locator('[data-screen="projects"] fieldset button.primary');
    await openList();
    for (const [count, title] of ["Garden", "Picnic"].entries()) {
      await browserExpect(primary).toHaveText(["+ New"]);
      await browserExpect(page.locator(".projects-wood")).toHaveCount(count);
      await primary.click();
      await browserExpect(primary).toHaveText(["Create project"]);
      await page.getByLabel("Project name").fill(title);
      await primary.click();
      await page.waitForURL("**/projects/*");
      await page.evaluate(() => window.reviewFixture.open(location.pathname));
      await browserExpect(page.locator(".projects-head h1")).toHaveText(title);
      await openList();
      await browserExpect(primary).toHaveText(["+ New"]);
      await browserExpect(page.locator(".tile-title")).toContainText([title]);
    }
  } finally {
    await browser.close();
  }
}, 60000);
