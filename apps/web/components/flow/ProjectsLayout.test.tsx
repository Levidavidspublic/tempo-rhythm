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
