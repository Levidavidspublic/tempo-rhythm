import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = (file: string) => readFileSync(join(import.meta.dir, "../../scripts", file), "utf8");
const runner = source("tempo-walk.ts");
const js = (text: string) => new Bun.Transpiler({ loader: "ts" }).transformSync(text);

test("a slice brings along earlier dependencies of the same area, in order", () => {
  const block = runner.match(/if \(process.env.TEMPO_WALK_SLICE\) \{[\s\S]*?^}/m)![0];
  const steps = ["one", "two", "three", "four", "five", "six"].map((name, i, all) => ({
    area: i ? "capture" : "jobs", label: (i ? "capture" : "jobs") + ": " + name,
    step: { name, needs: i === 2 || i === 3 ? [all[i - 1]] : [] },
  }));
  const slice = new Function("areaSteps", "process", "wanted", js(block));
  const select = (part: string) => {
    const picked = [...steps];
    slice(picked, { env: { TEMPO_WALK_SLICE: part } }, ["capture", "jobs"]);
    return picked.map(({ step }) => step.name);
  };
  expect(select("2/3")).toEqual(["two", "three", "four"]);
  expect(select("3/3")).toEqual(["five", "six"]);
});

test("only the pending page's expected 404 and corresponding resource error are quiet", () => {
  const block = runner.slice(runner.indexOf("const path = (url:"), runner.indexOf("return p;", runner.indexOf("const path = (url:")));
  const handlers: Record<string, (event: unknown) => void> = {};
  const seen: string[] = [];
  const page = { on: (name: string, handler: () => void) => { handlers[name] = handler; }, url: () => url };
  const url = "https://example.invalid/chat";
  new Function("p", "record", "expectedRefusal", js(block))(page, (s: string) => seen.push(s), { page, url });
  const response = (status: number, path = url) => ({ status: () => status, url: () => path, request: () => ({ isNavigationRequest: () => true }) });
  handlers.response(response(404));
  handlers.console({ type: () => "error", text: () => "Failed to load resource: the server responded with a status of 404", location: () => ({ url }) });
  expect(seen).toEqual([]);
  handlers.response(response(500));
  handlers.response(response(404, url + "/unexpected"));
  handlers.pageerror({});
  handlers.requestfailed({ url: () => url, failure: () => null });
  expect(seen).toHaveLength(4);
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
