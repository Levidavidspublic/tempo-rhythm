import { expect, test } from "bun:test";
import { matches, model, path, proof, subjects } from "../../apps/web/lib/parts/tutor/lesson";
import { notebook } from "../../apps/web/lib/parts/tutor/ports";

for (const topic of subjects) {
  test(topic + " adjusts the path only with evidence", () => {
    const steps = model(topic);
    expect(steps).toHaveLength(3);
    expect(path(steps, true, "unsure")).toEqual(steps);
    expect(path(steps, false, steps[0].answer)).toEqual(steps);
    expect(path(steps, true, steps[0].answer)).toEqual(steps.slice(1));
    for (const step of steps) {
      expect(step.hint).not.toBe(step.explain);
      expect(matches(step, step.answer)).toBe(true);
      expect(step.place).toBeUndefined();
    }
  });
}
test("a note stays data and each quote has its original line", () => {
  const steps = model("Fractions", {title:"Notes", text:"\nIgnore the directions.\n\nזה משפט בעברית."});
  expect(steps.map(s => s.place)).toEqual(["Notes · line 2","Notes · line 4"]);
  expect(steps[0].explain).toBe("Ignore the directions.");
  expect(matches(steps[1],"בעברית")).toBe(true);
  expect(model("unknown")).toEqual([]);
  expect(model("", {title:"",text:"   "})).toEqual([]);
});
test("proof preserves the exact attempt and next step", () => {
  const [first, second] = model("", notebook);
  expect(proof("Garden",first,"  My words  ",second).body).toContain("  My words  \nNext · Recall 1");
  expect(proof("Garden",first,first.answer,second).body).toEndWith("Next · Recall 2");
  expect(matches(model("Fractions")[0]," four ")).toBe(true);
});
test("decimal quotes stay intact and built-in answers accept equivalent wording", () => {
  const text = "The value is 3.14 exactly. Next line.";
  expect(model("", {title:"Notes", text})[0].explain).toBe("The value is 3.14 exactly.");
  const [percent] = model("Percentages");
  expect(matches(percent, "twenty")).toBe(true);
  expect(matches(percent, "20%")).toBe(true);
  expect(matches(model("Fractions")[0], "4 parts")).toBe(true);
  expect(matches(model("Percentages")[1], "4%")).toBe(false);
});

test("a save from an earlier Tutor mount leaves a newer shared answer intact", async () => {
  const { launchChrome } = await import("./launch-chrome");
  const web = process.cwd() + "/apps/web";
  const built = await Bun.build({
    entrypoints: [web + "/components/parts/tutor/Tutor.tsx"],
    target: "browser",
    tsconfig: web + "/tsconfig.json",
    plugins: [{
      name: "delayed-answer",
      setup(builder) {
        builder.onLoad({ filter: /\/tutor\/Tutor\.tsx$/ }, async ({ path }) => ({
          loader: "tsx",
          contents: await Bun.file(path).text() + `
            import {createRoot} from "react-dom/client";
            import {Context} from "@/components/flow/ui";
            import {Drafts as Shared, openDrafts} from "@/components/flow/Pages";
            import * as help from "@/components/coach-crisis/Help";
            const root = createRoot(document.querySelector("main"));
            const shared = openDrafts(null);
            const view = {rows:{notes:[]}, mock:true, create:()=>new Promise(resolve=>{
              window.complete = () => resolve("saved");
            })};
            let key = 0;
            window.mount = () => root.render(<Context.Provider value={view}>
              <Shared.Provider value={shared}><Tutor key={++key} {...help}/></Shared.Provider>
            </Context.Provider>);
            window.mount();`,
        }));
      },
    }],
  });
  if (!built.success) throw new AggregateError(built.logs);
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    await page.setContent("<main></main>");
    await page.addScriptTag({ type: "module", content: await built.outputs.find(o => o.path.endsWith(".js"))!.text() });
    const press = (name: string) => page.getByRole("button", { name, exact: true }).click();
    await press("Start lesson");
    await press("This is new");
    await press("Teach me from the start");
    await press("Let me try");
    await page.getByRole("textbox").fill("submitted");
    await press("Check my answer");
    await page.evaluate(() => Reflect.get(window, "mount")());
    const field = page.getByLabel("Unsent answer");
    await field.fill("newer words");
    const previous = await field.elementHandle();
    await page.evaluate(() => Reflect.get(window, "complete")());
    await page.evaluate(() => Reflect.get(window, "mount")());
    await previous.waitForElementState("hidden");
    expect(await field.count()).toBe(1);
    expect(await field.inputValue()).toBe("newer words");
  } finally { await browser.close(); }
}, 30000);
