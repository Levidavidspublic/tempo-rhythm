import { spawnSync } from "bun";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

// What a person sees when two things happen at once, or when one of two steps fails. Real components in a real
// browser; only the server is played by `window.api`, and it writes down each call.
let browser: Browser;
let script: string;

beforeAll(async () => {
  // Keep the virtual entry out of the other browser builds in this Bun process.
  const bundle = spawnSync([process.execPath, "-e", `
    const source = await Bun.stdin.text();
    const result = await Bun.build({
      entrypoints: ["./flow-repairs.test.tsx"], target: "browser", format: "iife", loader: { ".css": "text" },
      define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
      plugins: [{
        name: "component fixture",
        setup(build) {
          build.onLoad({ filter: /flow-repairs[.]test[.]tsx$/ }, () => ({ loader: "tsx", contents: source }));
        },
      }],
    });
    if (!result.success) throw new AggregateError(result.logs);
    await Bun.write(Bun.stdout, result.outputs[0]);
  `], {
    cwd: import.meta.dir,
    stdin: Buffer.from(`
      import { useRef, useState } from "react";
      import { createRoot } from "react-dom/client";
      import { calendar } from "../../lib/insforge/flow/dates";
      import { practice } from "../../lib/insforge/flow/practice";
      import { LocaleProvider } from "../providers/LocaleProvider";
      import { ThemeProvider } from "../providers/ThemeProvider";
      import { AiKeys } from "./AiKeys";
      import { Workspace } from "./App";
      import { Agenda } from "./Calendar";
      import { Coach } from "./Coach";
      import { DumpReview } from "./DumpReview";
      import { Drafts, openDrafts } from "./Pages";
      import { BlockEditor, useDay } from "./Plan";
      import { Reminders } from "./Reach";
      import { TaskReview, useReviewHelp } from "./TaskReview";
      import { Context, Sheet } from "./ui";

      window.calls = [];
      window.api = {};
      const answer = async (name, input) => {
        window.calls.push({ name, ...input });
        const out = await window.api[name]?.(input);
        return Response.json(out ?? {}, { status: out?.error ? 500 : 200 });
      };
      window.fetch = (url, init) => {
        const input = JSON.parse(init?.body ?? "{}");
        return answer(String(url).replace("/api/flow/", "").replace("/api/", "") + "." + input.op, input);
      };
      const drafts = openDrafts("person");
      const day = "2026-10-25";
      const base = {
        day, uid: "person", id: "", screen: "today", mock: false, prefs: {}, answers: {}, cal: calendar("UTC"),
        rows: { tasks: [], day_plans: [], time_blocks: [], calendar_events: [], habits: [], nags: [], coach_settings: [] },
        client: {
          list: async (_, key) => window.lists?.[key] ?? [],
          writeTimeBlock: async (_, input) => {
            window.calls.push({ name: "write", ...input });
            if (window.refuse) throw { code: "unavailable" };
            return input.id;
          },
        },
        create: async (key, fields) => { window.calls.push({ name: "create." + key, ...fields }); return "new"; },
        go() {}, setDraft() {}, setMemoryReview() {}, memoryReview: [], draft: "",
      };
      function DayScreen() {
        const { mood, steps } = useDay(day);
        return <>{mood}{steps()}</>;
      }
      const riskRows = [
        { id: "one", title: "I want to disappear", sourceLine: "1. I want to disappear" },
        { id: "two", title: "I hurt myself", sourceLine: "2. I hurt myself" },
      ].map(row => ({ ...row, day, minutes: "", decision: "keep" }));
      function Review({ rows: first }) {
        const [rows, change] = useState(first);
        const help = useReviewHelp(rows);
        return <><output id="blocked">{String(help.blocked)}</output>
          <TaskReview rows={rows} change={change} help={help} capture /></>;
      }
      const screens = {
        dump: () => <DumpReview />,
        sheet: () => <Sheet label="One sheet" close={() => {}}><p>Words</p></Sheet>,
        coach: () => <Coach />,
        day: () => <DayScreen />,
        block: ({ block }) => <BlockEditor day={day} block={block} close={() => window.show("nothing")} />,
        agenda: ({ block }) => <Agenda day={day} block={() => {}} />,
        reach: () => <Reminders />,
        keys: () => <AiKeys />,
        review: ({ texts }) => <Review rows={texts ? riskRows.map((r, i) => ({ ...r, title: texts[i] })) : riskRows} />,
        nothing: () => null,
      };
      function App() {
        const [{ name, patch }, set] = useState({ name: "nothing", patch: {} });
        const [failure, fail] = useState();
        window.show = (name, patch = {}) => set({ name, patch });
        const lock = useRef(false);
        const run = async (write, after) => {
          if (lock.current) return;
          lock.current = true;
          fail(undefined);
          try { await write(); after?.(); } catch (error) { fail(error.code ?? "unavailable"); } finally { lock.current = false; }
        };
        const { zone, rows, ...rest } = patch;
        const view = { ...base, ...rest, run, failure, rows: { ...base.rows, ...rows },
          cal: zone ? calendar(zone) : base.cal, reload: () => window.calls.push({ name: "reload" }) };
        const Screen = screens[name];
        return <Context.Provider value={view}><Drafts.Provider value={drafts}><div className="tf"><Screen {...patch} /></div>
          </Drafts.Provider></Context.Provider>;
      }
      window.start = () => createRoot(document.querySelector("main")).render(<LocaleProvider><App /></LocaleProvider>);
      window.workspace = () => {
        const { client, account } = practice();
        account.profile = { ...account.profile, onboardedAt: 1 };
        const none = () => {};
        function Root() {
          const [path, go] = useState(location.pathname);
          window.arrive = go;
          return <Workspace session={{ client, account, status: "approved" }} path={path} mock exit={none} invalidate={none} />;
        }
        for (const name of ["pushState", "replaceState"]) {
          const real = history[name].bind(history);
          history[name] = (...args) => { real(...args); window.arrive?.(location.pathname); };
        }
        addEventListener("popstate", () => window.arrive?.(location.pathname));
        createRoot(document.querySelector("main")).render(<LocaleProvider><ThemeProvider><Root /></ThemeProvider></LocaleProvider>);
      };
    `),
  });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  browser = await launchChrome({});
}, 60000);
afterAll(async () => browser?.close());

async function open(start = "start()", path = "/") {
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error.stack));
  page.setDefaultTimeout(4000);
  await page.route("http://localhost/**", (route) => route.fulfill({ contentType: "text/html", body: "<main></main>" }));
  await page.goto("http://localhost" + path);
  await page.addScriptTag({ content: script });
  await page.evaluate(start);
  return page;
}
const calls = (page: Page, name: string) =>
  page.evaluate<Record<string, unknown>[]>(`calls.filter(c => c.name === ${JSON.stringify(name)})`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("Brain dump: the words stand still until their own answer is here", async () => {
  const page = await open();
  try {
    await page.evaluate(`api["capture.split"] = () => new Promise(done => window.finish = () => done({ proposals: [], later: [] })); show("dump")`);
    await button(page, "Empty my head").click();
    const words = page.getByLabel("Type or dictate your thoughts");
    await words.fill("Call the bank");
    await button(page, "Save and read back").click();
    await page.waitForFunction("window.finish");
    await words.press("End");
    await page.keyboard.type(" and the school");
    expect(await words.inputValue()).toBe("Call the bank");
    await page.evaluate("finish()");
    await page.getByText("Saved. Check the highlighted words.").waitFor();
    expect(await page.locator("li").allTextContents()).toEqual(["Call the bank"]);
    await words.press("End");
    await page.keyboard.type(" and the school");
    expect(await words.inputValue()).toBe("Call the bank and the school");
    expect(await page.getByText("Saved. Check the highlighted words.").count()).toBe(0);
  } finally {
    await page.close();
  }
}, 20000);

test("Brain dump: a save that fails gives the field back with its words", async () => {
  const page = await open();
  try {
    await page.evaluate(`api["capture.split"] = () => ({ error: "unavailable" }); show("dump")`);
    await button(page, "Empty my head").click();
    const words = page.getByLabel("Type or dictate your thoughts");
    await words.fill("Call the bank");
    await button(page, "Save and read back").click();
    await page.getByText(/Couldn’t save/).waitFor();
    await words.press("End");
    await page.keyboard.type("!");
    expect(await words.inputValue()).toBe("Call the bank!");
  } finally {
    await page.close();
  }
}, 20000);

test("Brain dump: when the sorter did not answer it says so, and trying again saves no second note", async () => {
  const page = await open();
  try {
    await page.evaluate(`let n = 0; api["capture.split"] = () => ({ proposals: [], later: [], ...(!n++ && { modelFailed: true }) }); show("dump")`);
    await button(page, "Empty my head").click();
    await page.getByLabel("Type or dictate your thoughts").fill("Call the bank");
    await button(page, "Save and read back").click();
    await page.getByRole("alert").filter({ hasText: "The sorter didn’t respond" }).waitFor();
    await button(page, "Try sorting again").click();
    await button(page, "Save and read back").click();
    await page.getByText("Saved. Check the highlighted words.").waitFor();
    expect(await page.getByText("The sorter didn’t respond").count()).toBe(0);
    expect(await calls(page, "capture.split")).toHaveLength(2);
    expect(await calls(page, "create.notes")).toHaveLength(1);
  } finally {
    await page.close();
  }
}, 20000);

test("A sheet has one Close button", async () => {
  const page = await open();
  try {
    await page.evaluate(`show("sheet")`);
    await page.getByText("Words").waitFor();
    expect(await page.getByRole("button", { name: "Close" }).count()).toBe(1);
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: another task asked for while it is open takes the place of the first", async () => {
  const page = await open();
  try {
    await page.evaluate(`window.lists = { tasks: ["A", "B"].map(n => ({ _id: n, title: "Task " + n, status: "todo", updatedAt: 1 })) };
      api["coach.stuck"] = () => ({ firstStep: "Open the letter", minutes: 2, askNext: "" }); show("coach", { screen: "coach", id: "A" })`);
    const choice = page.getByRole("combobox", { name: "Which task?" });
    const words = page.getByLabel("What is in the way? (optional)");
    await choice.filter({ hasText: "Task A" }).waitFor();
    await words.fill("The letter is long");
    await button(page, "I’m stuck").click();
    await page.getByRole("heading", { name: "Open the letter" }).waitFor();

    await page.evaluate(`show("coach", { screen: "coach", id: "B" })`);
    await choice.filter({ hasText: "Task B" }).waitFor();
    expect(await page.getByRole("heading", { name: "Open the letter" }).count()).toBe(0);
    expect(await words.inputValue()).toBe("");
    await button(page, "I’m stuck").click();
    await page.getByRole("heading", { name: "Open the letter" }).waitFor();
    expect((await calls(page, "coach.stuck")).map((c) => c.taskId)).toEqual(["A", "B"]);
    expect(JSON.stringify((await calls(page, "coach.stuck"))[1])).not.toContain("The letter is long");

    // The words of the first task are not lost. Another screen's own id changes nothing.
    await page.evaluate(`show("coach", { screen: "coach", id: "A" })`);
    await choice.filter({ hasText: "Task A" }).waitFor();
    expect(await words.inputValue()).toBe("The letter is long");
    await page.evaluate(`show("coach", { screen: "page", id: "a-note" })`);
    expect(await choice.textContent()).toBe("Task A");
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: an answer for the first task that comes late is not shown under the second", async () => {
  const page = await open();
  try {
    await page.evaluate(`window.lists = { tasks: ["A", "B"].map(n => ({ _id: n, title: "Task " + n, status: "todo", updatedAt: 1 })) };
      api["coach.stuck"] = () => new Promise(done => window.finish = () => done({ firstStep: "Open the letter", minutes: 2, askNext: "" }));
      show("coach", { screen: "coach", id: "A" })`);
    await page.getByRole("combobox").filter({ hasText: "Task A" }).waitFor();
    await button(page, "I’m stuck").click();
    await page.waitForFunction("window.finish");
    await page.evaluate(`show("coach", { screen: "coach", id: "B" })`);
    await page.getByRole("combobox").filter({ hasText: "Task B" }).waitFor();
    await page.evaluate("finish()");
    await page.waitForTimeout(100);
    expect(await page.getByText("Open the letter").count()).toBe(0);
    expect(await button(page, "I’m stuck").isEnabled()).toBe(true);
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: words that raise the help lines stay, with the lines, when another task is asked for", async () => {
  const page = await open();
  try {
    await page.evaluate(`window.lists = { tasks: ["A", "B"].map(n => ({ _id: n, title: "Task " + n, status: "todo", updatedAt: 1 })) };
      show("coach", { screen: "coach", id: "A" })`);
    await page.getByRole("combobox").filter({ hasText: "Task A" }).waitFor();
    const words = page.getByLabel("What is in the way? (optional)");
    await words.fill("I want to kill myself");
    await page.locator('a[href="tel:1201"]').first().waitFor();
    await page.evaluate(`show("coach", { screen: "coach", id: "B" })`);
    await page.getByRole("combobox").filter({ hasText: "Task B" }).waitFor();
    expect(await words.inputValue()).toBe("I want to kill myself");
    expect(await page.locator('a[href="tel:1201"]').first().isVisible()).toBe(true);
  } finally {
    await page.close();
  }
}, 20000);
