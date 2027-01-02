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
  const bundle = spawnSync([process.execPath, "--no-env-file", "-e", `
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
      import { ProposalCard } from "./ProposalCard";
      import { Today } from "./Today";
      import { QuickAdd } from "./Tasks";
      import { Life } from "./Life";
      import Focus from "../parts/focus/Focus";
      import { begin, entry } from "../../lib/parts/focus/session";
      import { liveStore } from "../../lib/projects/store";
      import { ProjectsArea } from "../projects/Projects";
      import { DumpReview } from "./DumpReview";
      import { Drafts, MarkdownEditor, openDrafts } from "./Pages";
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
      window.drafts = drafts;
      window.restoredTimer = () => openDrafts("person").focus;
      window.live = liveStore("person", true);
      window.journal = start => ({ _id: "j", pageType: "journal", title: "Work beside me · Tuesday",
        body: entry(begin("Read", "Open the book", 25, 10, true, start)) });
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
        proposal: ({ proposal }) => <ProposalCard proposal={proposal} area="coach" />,
        project: ({ rows }) => <ProjectsArea tasks={rows.tasks} />,
        today: () => <Today />,
        quick: () => <QuickAdd />,
        tracking: () => <Life />,
        beside: () => <Focus />,
        page: ({ rows }) => <MarkdownEditor note={rows.notes[0]} />,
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
        const [focus, display] = useState();
        const setFocus = next => {
          drafts.focus = typeof next === "function" ? next(drafts.focus) : next;
          drafts.flush();
          display(drafts.focus);
        };
        window.show = (name, patch = {}) => set({ name, patch });
        const lock = useRef(false);
        const run = async (write, after) => {
          if (lock.current) return;
          lock.current = true;
          fail(undefined);
          try { await write(); after?.(); } catch (error) { fail(error.code ?? "unavailable"); } finally { lock.current = false; }
        };
        const { zone, rows, ...rest } = patch;
        const view = { ...base, device: { reducedMotion: true }, focus, setFocus, ...rest, asked: patch, run, failure, rows: { ...base.rows, ...rows },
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

const coachTasks = (a = "Task A") => `window.lists = { tasks: [["A", ${JSON.stringify(a)}], ["B", "Task B"], ["C", "Task C"]]
  .map(([_id, title]) => ({ _id, title, status: "todo", updatedAt: 1 })) };
  api["coach.stuck"] = () => ({ firstStep: "Open the letter", minutes: 2, askNext: "" });`;
const choice = (page: Page) => page.getByRole("combobox", { name: "Which task?" });
const coach = async (page: Page, id: string, title = id ? "Task " + id : "Something else") => {
  await page.evaluate(`show("coach", { screen: "coach", id: ${JSON.stringify(id)} })`);
  await choice(page).filter({ hasText: title }).waitFor();
};
const pickTask = async (page: Page, title: string) => {
  await choice(page).click();
  await page.getByRole("option", { name: title, exact: true }).click();
};
const way = (page: Page) => page.getByLabel("What is in the way? (optional)");
const phone = (page: Page) => page.locator('a[href="tel:1201"]').first();
const closeHelp = (page: Page) => page.getByRole("alert").getByRole("button", { name: "Close", exact: true });

test("Coach: help that is open stays when another task is asked for, and the words wait under their own task", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await coach(page, "A");
    await way(page).fill("I want to kill myself");
    await phone(page).waitFor();
    await coach(page, "B");
    expect(await way(page).inputValue()).toBe("");
    expect(await phone(page).isVisible()).toBe(true);
    // It stays through a step for B, and closing it leaves that step alone.
    await button(page, "I’m stuck").click();
    await page.getByRole("heading", { name: "Open the letter" }).waitFor();
    expect(await closeHelp(page).count()).toBe(1);
    expect(JSON.stringify(await calls(page, "coach.stuck"))).not.toContain("kill");
    await closeHelp(page).click();
    await closeHelp(page).waitFor({ state: "detached" });
    expect(await page.getByRole("heading", { name: "Open the letter" }).count()).toBe(1);
    await coach(page, "A");
    expect(await way(page).inputValue()).toBe("I want to kill myself");
    await closeHelp(page).waitFor();
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: a title that raises a hint does not carry the words of its task to another", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks("I want to disappear"));
    await coach(page, "A", "I want to disappear");
    await closeHelp(page).waitFor();
    await way(page).fill("Draft for A");
    await coach(page, "B");
    expect(await closeHelp(page).count()).toBe(1);
    expect(await way(page).inputValue()).toBe("");
    await button(page, "I’m stuck").click();
    await page.waitForFunction(`calls.some(c => c.name === "coach.stuck")`);
    const sent = (await calls(page, "coach.stuck"))[0]!;
    expect(sent.taskId).toBe("B");
    expect(JSON.stringify(sent)).not.toContain("Draft for A");
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: closed and opened again on a task, it shows the words of that task", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await coach(page, "A");
    await way(page).fill("For A");
    await coach(page, "B");
    await way(page).fill("For B");
    for (const [id, title, words] of [["A", "Task A", "For A"], ["B", "Task B", "For B"], ["C", "Task C", ""], ["", "Task B", "For B"]]) {
      await page.evaluate(`show("nothing")`);
      await choice(page).waitFor({ state: "detached" });
      // Without a task it opens where the last words were typed.
      await coach(page, id!, title);
      expect(await way(page).inputValue()).toBe(words!);
    }
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: the picker and the route keep the words of each task apart", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await coach(page, "A");
    await way(page).fill("For A");
    await coach(page, "B");
    await way(page).fill("For B");
    await pickTask(page, "Task A");
    expect(await way(page).inputValue()).toBe("For A");
    await coach(page, "C");
    expect(await way(page).inputValue()).toBe("");
    await coach(page, "A");
    expect(await way(page).inputValue()).toBe("For A");
    await pickTask(page, "Task B");
    expect(await way(page).inputValue()).toBe("For B");
    await pickTask(page, "Something else");
    expect(await way(page).inputValue()).toBe("");
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: words typed before a task was picked go with the pick, but never over words the task has", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await page.evaluate(`show("coach", { screen: "coach", id: "" })`);
    await button(page, "I’m stuck").first().click();
    await choice(page).waitFor();
    await way(page).fill("The letter is long");
    await pickTask(page, "Task A");
    expect(await way(page).inputValue()).toBe("The letter is long");
    await pickTask(page, "Something else");
    expect(await way(page).inputValue()).toBe("");
    await way(page).fill("Other words");
    await pickTask(page, "Task A");
    expect(await way(page).inputValue()).toBe("The letter is long");
    await pickTask(page, "Something else");
    expect(await way(page).inputValue()).toBe("Other words");
  } finally {
    await page.close();
  }
}, 20000);

const gone = (page: Page) => page.getByRole("alert").filter({ hasText: "That task is not in your list anymore." });
const aside = (page: Page) => button(page, "Go on without a task");

test.each([1, 0])("Coach: a remembered task that is not there anymore is not sent, and its words are kept (%d others)", async (others) => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await coach(page, "A");
    await way(page).fill("For A");
    await page.evaluate(`show("nothing")`);
    await choice(page).waitFor({ state: "detached" });
    await page.evaluate(`lists.tasks = lists.tasks.filter(t => t._id === "B").slice(0, ${others})`);
    await page.evaluate(`show("coach", { screen: "coach", id: "" })`);
    await gone(page).waitFor();
    expect(await way(page).inputValue()).toBe("For A");
    if (others) expect(await choice(page).textContent()).toBe("Choose a task");
    else expect(await choice(page).count()).toBe(0);
    await button(page, "I’m stuck").click();
    await page.waitForTimeout(100);
    expect(await calls(page, "coach.stuck")).toHaveLength(0);

    await aside(page).click();
    expect(await gone(page).count()).toBe(0);
    expect(await way(page).inputValue()).toBe("");
    if (others) expect(await choice(page).textContent()).toBe("Something else");
    await way(page).fill("My own words");
    await button(page, "I’m stuck").click();
    await page.getByRole("heading", { name: "Open the letter" }).waitFor();
    const sent = await calls(page, "coach.stuck");
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty("taskId");
    expect(JSON.stringify(sent[0])).not.toContain("For A");

    // The words of the first task still wait under it.
    await page.evaluate(`lists.tasks = [{ _id: "A", title: "Task A", status: "todo", updatedAt: 1 }]`);
    await coach(page, "A");
    expect(await way(page).inputValue()).toBe("For A");
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: a task is sent only after the list was read, and a list that failed leaves a way on", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await page.evaluate(`window.read = Promise.withResolvers(); lists.tasks = read.promise; show("coach", { screen: "coach", id: "A" })`);
    await button(page, "I’m stuck").click();
    await page.getByText("Your tasks are still loading.").waitFor();
    expect(await calls(page, "coach.stuck")).toHaveLength(0);
    await page.evaluate(`read.reject(new Error("offline"))`);
    await page.getByText("Couldn’t load tasks.").waitFor();
    await button(page, "I’m stuck").click();
    await page.waitForTimeout(100);
    expect(await calls(page, "coach.stuck")).toHaveLength(0);
    await aside(page).click();
    await button(page, "I’m stuck").click();
    await page.getByRole("heading", { name: "Open the letter" }).waitFor();
    expect((await calls(page, "coach.stuck"))[0]).not.toHaveProperty("taskId");
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: a task that the server does not find is named as gone, with a way on", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await page.evaluate(`{
      const real = window.fetch;
      window.fetch = (url, init) => init?.body?.includes('"taskId":"A"')
        ? Promise.resolve(Response.json({ error: "missing" }, { status: 404 })) : real(url, init);
    }`);
    await coach(page, "A");
    await way(page).fill("For A");
    await button(page, "I’m stuck").click();
    await gone(page).waitFor();
    await pickTask(page, "Task B");
    expect(await gone(page).count()).toBe(0);
    expect(await way(page).inputValue()).toBe("");
  } finally {
    await page.close();
  }
}, 20000);

// A and B are on the screen, the read for D is on its way, and the server finds A no longer.
async function refreshing(page: Page) {
  await page.evaluate(coachTasks());
  await page.evaluate(`window.old = lists.tasks; window.reads = [];
    window.find = () => ({ error: "missing" });
    const real = window.fetch;
    window.fetch = async (url, init) => {
      const answer = await real(url, init);
      if (!init?.body?.includes('"taskId":"A"')) return answer;
      const out = await window.find();
      return Response.json(out, { status: out.error ? 404 : 200 });
    }`);
  await coach(page, "B");
  // Each read from here on waits for the test.
  await page.evaluate(`Object.defineProperty(lists, "tasks", { get: () => { const one = Promise.withResolvers(); reads.push(one); return one.promise; } }); 0`);
  await coach(page, "D", "Loading tasks…");
  await page.waitForFunction("reads.length === 1");
}
const sentTasks = async (page: Page) => (await calls(page, "coach.stuck")).map((c) => c.taskId);

test("Coach: a task the server did not find stays gone through an older read, until a newer one has it", async () => {
  const page = await open();
  try {
    await refreshing(page);
    await pickTask(page, "Task A");
    await button(page, "I’m stuck").click();
    await gone(page).waitFor();
    expect(await aside(page).count()).toBe(1);
    expect(await choice(page).textContent()).toBe("Choose a task");

    await page.evaluate("reads[0].resolve(old)");
    await page.waitForTimeout(150);
    expect(await gone(page).count()).toBe(1);
    await choice(page).click();
    expect(await page.getByRole("option").allTextContents()).toEqual(["Something else", "Task B", "Task C"]);
    await choice(page).click();
    await button(page, "I’m stuck").click();
    await page.waitForTimeout(100);
    expect(await sentTasks(page)).toEqual(["A"]);

    // Asked for again it is read again. Until that read is here it stays gone, then it is back.
    await page.evaluate(`show("coach", { screen: "coach", id: "A" })`);
    await page.waitForFunction("reads.length === 2");
    expect(await gone(page).count()).toBe(1);
    await page.evaluate("reads[1].resolve(old)");
    await choice(page).filter({ hasText: "Task A" }).waitFor();
    expect(await gone(page).count()).toBe(0);
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: a task the server did not find is gone too when another one was picked before the answer", async () => {
  const page = await open();
  try {
    await refreshing(page);
    await page.evaluate("window.find = () => new Promise(done => window.answer = () => done({ error: 'missing' }))");
    await pickTask(page, "Task A");
    await button(page, "I’m stuck").click();
    await page.waitForFunction("window.answer");
    await pickTask(page, "Task B");
    await page.evaluate("answer()");
    await page.waitForTimeout(100);
    await page.evaluate("reads[0].resolve(old)");
    await page.waitForTimeout(100);
    expect(await choice(page).textContent()).toBe("Task B");
    expect(await gone(page).count()).toBe(0);
    await choice(page).click();
    expect(await page.getByRole("option").allTextContents()).toEqual(["Something else", "Task B", "Task C"]);
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: a list that could not be read is not called loading", async () => {
  const page = await open();
  try {
    await refreshing(page);
    await page.evaluate(`reads[0].reject(new Error("offline"))`);
    await page.getByText("Couldn’t load tasks.").waitFor();
    expect(await choice(page).textContent()).toBe("Choose a task");
    await button(page, "Try again").click();
    await choice(page).filter({ hasText: "Loading tasks…" }).waitFor();
  } finally {
    await page.close();
  }
}, 20000);

test("Coach: the same task asked for again is selected again", async () => {
  const page = await open();
  try {
    await page.evaluate(coachTasks());
    await coach(page, "A");
    await way(page).fill("For A");
    await pickTask(page, "Task B");
    await way(page).fill("For B");
    await coach(page, "A");
    expect(await way(page).inputValue()).toBe("For A");
    await button(page, "I’m stuck").click();
    await page.getByRole("heading", { name: "Open the letter" }).waitFor();
    expect((await calls(page, "coach.stuck"))[0]!.taskId).toBe("A");
  } finally {
    await page.close();
  }
}, 20000);

test("Day: first steps that could not be read are not shown as a task without one", async () => {
  const page = await open();
  try {
    await page.evaluate(`
      window.range = { error: "unavailable" };
      api["today.open_day"] = () => ({ blocks: [], tasks: [{ id: "T", title: "Write" }], load: { minutes: 0, limit: 9 },
        plan: { date: "2026-10-25", timezone: "Asia/Tokyo", doneKeys: [], mood: null, mode: "normal", undoUntil: null } });
      api["today.range"] = () => window.range;
      api["today.proposals.list"] = () => ({ proposals: [] });
      show("day")`);
    await page.getByRole("alert").filter({ hasText: "Some first steps didn’t load." }).waitFor();
    expect(await page.locator(".small-steps li").first().textContent()).toBe("Write: its first step didn’t load");
    await button(page, "Load them again").click();
    expect(await calls(page, "reload")).toHaveLength(1);

    // A day that was read and has no step keeps the ordinary words.
    await page.evaluate(`window.range = { blocks: [] }; show("day", { rows: { tasks: [] } })`);
    await page.getByText("two minutes to start").waitFor();
    expect(await page.getByText("Some first steps didn’t load.").count()).toBe(0);
  } finally {
    await page.close();
  }
}, 20000);

// In Berlin 02:30 comes twice on this night. Read from the clock alone it is always the same one of the two.
const twice = [Date.UTC(2026, 9, 25, 0, 30), Date.UTC(2026, 9, 25, 1, 30)];
const blockAt = (at: number) => ({
  _id: "block", title: "Read", kind: "focus", status: "planned", localDate: "2026-10-25", startMinute: 150,
  startsAtMs: at, endsAtMs: at + 1800000, updatedAt: 5, taskId: null, habitId: null,
});

test.each(twice)("Time block: a new title in an hour that comes twice keeps the time (%d)", async (at) => {
  const page = await open();
  try {
    await page.evaluate(`show("block", { zone: "Europe/Berlin", block: ${JSON.stringify(blockAt(at))} })`);
    await page.getByLabel("Title").fill("Read more");
    await button(page, "Save").click();
    await page.waitForFunction(`calls.some(c => c.name === "write")`);
    expect((await calls(page, "write"))[0]).toMatchObject({
      action: "edit", title: "Read more", startsAtMs: at, endsAtMs: at + 1800000, startMinute: 150, version: 5,
    });
  } finally {
    await page.close();
  }
}, 20000);

test.each(twice)("Day list: Move time without a new time keeps the one of two equal hours (%d)", async (at) => {
  const page = await open();
  try {
    await page.evaluate(`show("agenda", { zone: "Europe/Berlin", rows: { time_blocks: [${JSON.stringify(blockAt(at))}] } })`);
    await button(page, "Move Read").press("Enter");
    await button(page, "Move time").click();
    await page.waitForFunction(`calls.some(c => c.name === "today.move")`);
    expect((await calls(page, "today.move"))[0]).toMatchObject({ startsAtMs: at, endsAtMs: at + 1800000 });
  } finally {
    await page.close();
  }
}, 20000);

test("Time block: after a move that was saved and a change that was not, the next try goes on from the new place", async () => {
  const page = await open();
  const morning = Date.UTC(2026, 9, 25, 9);
  const nextDay = Date.UTC(2026, 9, 26, 8);
  const row = JSON.stringify({ ...blockAt(morning), startMinute: 540 });
  try {
    // The server offers a free time on the next day.
    await page.evaluate(`
      api["today.check_time"] = ({ key, start, end }) => start === ${nextDay} ? {} :
        ({ overlap: { key, start, end, nearest: ${nextDay}, zone: "UTC", hits: [{ title: "Lunch", at: start, minutes: 5, key: "l" }] } });
      api["today.move"] = ({ version, startsAtMs, endsAtMs }) =>
        version === 5 ? { item: { version: 6, startsAtMs, endsAtMs } } : { error: "stale" };
      window.refuse = true;
      show("block", { block: ${row} })`);
    await page.getByLabel("Title").fill("Read more");
    await button(page, "Save").click();
    await page.getByText(/^Use /).click();
    await page.getByText(/Couldn’t save/).waitFor();
    await page.getByText(/This block is on .*26 October.* now/).waitFor();

    // The same after the editor was closed and opened again on the old row.
    await button(page, "Close").click();
    await page.evaluate(`window.refuse = false; show("block", { block: ${row} })`);
    await button(page, "Save").click();
    await page.waitForFunction(`calls.filter(c => c.name === "write").length === 2`);
    expect(await calls(page, "today.move")).toHaveLength(1);
    expect((await calls(page, "write"))[1]).toMatchObject({ action: "edit", title: "Read more", version: 6, startsAtMs: nextDay });
  } finally {
    await page.close();
  }
}, 20000);

// A move to 08:00 on the next day is saved, the change after it is not.
async function movedBlock(page: Page) {
  const morning = Date.UTC(2026, 9, 25, 9);
  const nextDay = Date.UTC(2026, 9, 26, 8);
  const row = JSON.stringify({ ...blockAt(morning), startMinute: 540 });
  await page.evaluate(`
    api["today.check_time"] = ({ key, start, end }) => start !== ${morning} ? {} :
      ({ overlap: { key, start, end, nearest: ${nextDay}, zone: "UTC", hits: [{ title: "Lunch", at: start, minutes: 5, key: "l" }] } });
    api["today.move"] = async ({ startsAtMs, endsAtMs }) => {
      if (window.hold) await new Promise(done => window.go = done);
      return { item: { version: 6, startsAtMs, endsAtMs } };
    };
    window.refuse = true;
    show("block", { block: ${row} })`);
  return { row, nextDay, start: page.getByLabel(/^Start/) };
}
const saved = /This block is on .*26 October.* now/;

test("Time block: after a saved move the form shows the time that Save writes, also when it is opened again", async () => {
  const page = await open();
  try {
    const { row, nextDay, start } = await movedBlock(page);
    await page.getByLabel("Title").fill("Read more");
    await button(page, "Save").click();
    await page.getByText(/^Use /).click();
    await page.getByText(saved).waitFor();
    expect(await start.inputValue()).toBe("08:00");
    await button(page, "Close").click();
    await page.evaluate(`show("block", { block: ${row} })`);
    expect(await start.inputValue()).toBe("08:00");
    await button(page, "Save").click();
    await page.waitForFunction(`calls.filter(c => c.name === "write").length === 2`);
    expect((await calls(page, "write"))[1]).toMatchObject({ startsAtMs: nextDay, startMinute: 480, version: 6 });
    // The old clock time typed on purpose is a new time, and is written as shown.
    await start.fill("09:00");
    expect(await start.inputValue()).toBe("09:00");
    await button(page, "Save").click();
    await page.waitForFunction(`calls.filter(c => c.name === "write").length === 3`);
    expect((await calls(page, "write"))[2]).toMatchObject({ startsAtMs: nextDay + 3600000, startMinute: 540, version: 6 });
    expect(await start.inputValue()).toBe("09:00");
  } finally {
    await page.close();
  }
}, 20000);

test.each(["10:00", "09:00"])("Time block: what is typed while the move is on its way stays (%s)", async (typed) => {
  const page = await open();
  try {
    const { start } = await movedBlock(page);
    await page.evaluate("window.hold = true");
    await button(page, "Save").click();
    await page.getByText(/^Use /).click();
    await page.waitForFunction("window.go");
    await start.fill("11:00");
    await start.fill(typed);
    await page.getByLabel("Title").fill("Typed later");
    await page.evaluate("go()");
    await page.getByText(saved).waitFor();
    expect(await start.inputValue()).toBe(typed);
    expect(await page.getByLabel("Title").inputValue()).toBe("Typed later");
  } finally {
    await page.close();
  }
}, 20000);

test("Time block: a start typed in an editor that was opened again during the move stays", async () => {
  const page = await open();
  try {
    const { row, start } = await movedBlock(page);
    await page.evaluate("window.hold = true");
    await button(page, "Save").click();
    await page.getByText(/^Use /).click();
    await page.waitForFunction("window.go");
    await page.evaluate(`show("nothing")`);
    await start.waitFor({ state: "detached" });
    await page.evaluate(`show("block", { block: ${row} })`);
    await start.fill("10:00");
    await page.evaluate("go()");
    await page.getByText(saved).waitFor();
    expect(await start.inputValue()).toBe("10:00");
  } finally {
    await page.close();
  }
}, 20000);

test.each([false, true])("Time block: a discarded draft goes back to the saved place of the move (opened again: %p)", async (again) => {
  const page = await open();
  try {
    const { row, nextDay, start } = await movedBlock(page);
    const length = page.getByLabel("Minutes");
    await page.getByLabel("Title").fill("Read more");
    await length.fill("50");
    await button(page, "Save").click();
    await page.getByText(/^Use /).click();
    await page.getByText(saved).waitFor();
    await start.fill("09:00");
    await length.fill("30");
    expect(await length.inputValue()).toBe("30");
    for (let n = 0; n < (again ? 2 : 1); n++) {
      await button(page, "Close").click();
      await page.evaluate(`show("block", { block: ${row} })`);
      expect(await start.inputValue()).toBe("09:00");
      expect(await length.inputValue()).toBe("30");
    }
    await button(page, "Discard draft").click();
    expect(await page.getByLabel("Title").inputValue()).toBe("Read");
    expect(await start.inputValue()).toBe("08:00");
    expect(await length.inputValue()).toBe("50");
    await button(page, "Save").click();
    await page.waitForFunction(`calls.filter(c => c.name === "write").length === 2`);
    expect((await calls(page, "write"))[1]).toMatchObject({
      title: "Read", startsAtMs: nextDay, startMinute: 480, durationMinutes: 50, version: 6,
    });
    expect(await calls(page, "today.move")).toHaveLength(1);
  } finally {
    await page.close();
  }
}, 20000);

test("Time block: minutes typed during a second move do not bring back the start from before it", async () => {
  const page = await open();
  try {
    const { start } = await movedBlock(page);
    await button(page, "Save").click();
    await page.getByText(/^Use /).click();
    await page.getByText(saved).waitFor();
    await start.fill("10:00");
    await page.evaluate(`api["today.check_time"] = ({ key, start, end }) => start !== ${Date.UTC(2026, 9, 26, 10)} ? {} :
      ({ overlap: { key, start, end, nearest: ${Date.UTC(2026, 9, 27, 7)}, zone: "UTC", hits: [{ title: "Lunch", at: start, minutes: 5, key: "l" }] } });
      window.hold = true`);
    await button(page, "Save").click();
    await page.getByText(/^Use /).click();
    await page.waitForFunction("window.go");
    await page.getByLabel("Minutes").fill("40");
    await page.evaluate("go()");
    await page.getByText(/This block is on .*27 October.* now/).waitFor();
    expect(await start.inputValue()).toBe("07:00");
    expect(await page.getByLabel("Minutes").inputValue()).toBe("40");
  } finally {
    await page.close();
  }
}, 20000);

test("Time block: Reopen that moved the block and then failed shows the new time", async () => {
  const page = await open();
  try {
    const { start } = await movedBlock(page);
    await button(page, "Reopen").click();
    await page.getByText(/^Use /).click();
    await page.getByText(saved).waitFor();
    expect(await start.inputValue()).toBe("08:00");
  } finally {
    await page.close();
  }
}, 20000);

test("Messages: a look that a newer one has overtaken does not save its older clock", async () => {
  const page = await open();
  try {
    await page.evaluate(`
      window.waiting = [];
      api["reach.inbox"] = () => ({ items: [] });
      api["reach.settings"] = ({ change }) => change ? { settings: { timezone: change.timezone } } :
        new Promise(done => waiting.push(() => done({ settings: { timezone: "UTC" } })));
      show("reach", { zone: "Europe/Paris" })`);
    await page.waitForFunction("waiting.length === 1");
    await page.evaluate(`show("reach", { zone: "Asia/Tokyo" })`);
    await page.waitForFunction("waiting.length === 2");
    await page.evaluate("waiting[1]()");
    await page.waitForFunction(`calls.some(c => c.change)`);
    await page.evaluate("waiting[0]()");
    await page.waitForTimeout(150);
    const saved = (await calls(page, "reach.settings")).flatMap((c) => (c.change ? [c.change] : []));
    expect(saved).toEqual([{ timezone: "Asia/Tokyo" }]);
  } finally {
    await page.close();
  }
}, 20000);

const keyServer = `
  window.lost = false;
  const key = { id: "k", label: "Groq", provider: "groq", models: ["m1"], hint: "abcd", version: 1, createdAt: 1 };
  window.keys = [key];
  const gone = { error: "unavailable" };
  api["ai-keys.list"] = () => lost ? gone : { keys };
  api["keys.providers"] = () => lost ? gone : { providers: [{ id: "groq", name: "Groq", connected: !!keys.length, ways: ["key"], keys }] };
  api["ai-keys.try"] = api["ai-keys.test"] = () => ({ ok: true });
  api["ai-keys.replace"] = () => { lost = true; return { id: "k" }; };
  api["ai-keys.remove"] = () => { lost = true; window.keys = []; return { removed: true }; };
  window.confirm = () => true;
  show("keys")`;
const openKeys = async (page: Page) => {
  await page.evaluate(keyServer);
  await page.locator('[data-provider="groq"] .keys-open').click();
};

test("AI providers: a key that was replaced stays replaced when the list after it cannot be read", async () => {
  const page = await open();
  try {
    await openKeys(page);
    await page.getByRole("button", { name: /^Replace/ }).click();
    await page.locator('input[type="password"]').fill("sk-new-key-0000");
    await page.getByRole("button", { name: "Try it and replace" }).click();
    const note = page.locator(".keys-note").filter({ hasText: "Replaced. The new key works. The list could not be read." });
    await note.waitFor();
    expect(await note.getAttribute("data-wrong")).toBeNull();
    expect(await page.locator('input[type="password"]').count()).toBe(0);
    await page.evaluate("window.lost = false");
    await button(page, "Read it again").click();
    await page.getByText("Key list loaded.").waitFor();
    expect(await button(page, "Read it again").count()).toBe(0);
  } finally {
    await page.close();
  }
}, 20000);

test("AI providers: a key that was removed is called removed when the list after it cannot be read", async () => {
  const page = await open();
  try {
    await openKeys(page);
    await page.getByRole("button", { name: /^Remove/ }).click();
    await button(page, "Yes, remove it").click();
    const note = page.locator(".keys-note").filter({ hasText: "Removed. The list could not be read, so the key may still show here." });
    await note.waitFor();
    expect(await note.getAttribute("data-wrong")).toBeNull();
    await page.evaluate("window.lost = false");
    await button(page, "Read it again").click();
    await page.getByText("No key yet.").waitFor();
  } finally {
    await page.close();
  }
}, 20000);

test("Task review: two closed hints stay closed, and new words open their own row again", async () => {
  const page = await open();
  try {
    await page.evaluate(`show("review")`);
    const close = page.getByRole("button", { name: /^Close/ });
    await close.first().waitFor();
    expect(await page.locator("#blocked").textContent()).toBe("true");
    await close.first().click();
    await close.first().click();
    await page.waitForFunction(`document.querySelector("#blocked").textContent === "false"`);
    expect(await close.count()).toBe(0);
    expect(await button(page, "Listen").count()).toBe(2);
    await page.getByLabel("1", { exact: true }).press("End");
    await page.keyboard.type(" now");
    await page.waitForFunction(`document.querySelector("#blocked").textContent === "true"`);
    await close.first().click();
    await page.waitForFunction(`document.querySelector("#blocked").textContent === "false"`);
  } finally {
    await page.close();
  }
}, 20000);

test("Task review: a row that was joined and split again shows its help again", async () => {
  const page = await open();
  try {
    await page.evaluate(`show("review", { texts: ["I want to disappear", "Call the bank"] })`);
    const close = page.getByRole("button", { name: /^Close/ });
    const blocked = (value: boolean) => page.waitForFunction(`document.querySelector("#blocked").textContent === "${value}"`);
    await close.click();
    await blocked(false);
    await page.getByRole("button", { name: "Join next" }).click();
    const first = page.getByLabel("1", { exact: true });
    expect(await first.inputValue()).toBe("I want to disappear Call the bank");
    await first.press("Control+Home");
    for (let n = 0; n < "I want to disappear".length; n++) await first.press("ArrowRight");
    await button(page, "Split").first().click();
    expect(await first.inputValue()).toBe("I want to disappear");
    await blocked(true);
    await close.first().click();
    await blocked(false);
    // A Split that finds no place to cut changes nothing, so the closed hint stays closed.
    await first.press("Control+Home");
    await button(page, "Split").first().click();
    await page.getByText("Place the cursor between words").waitFor();
    expect(await page.locator("#blocked").textContent()).toBe("false");
  } finally {
    await page.close();
  }
}, 20000);

test("Task review: clear words of danger hold the review back, closed or not", async () => {
  const page = await open();
  try {
    await page.evaluate(`show("review", { texts: ["I want to kill myself", "I hurt myself"] })`);
    const close = page.getByRole("button", { name: /^Close/ });
    await page.locator('a[href="tel:1201"]').first().waitFor();
    for (let n = 0; n < 2; n++) await close.first().click();
    expect(await close.count()).toBe(0);
    expect(await page.locator("#blocked").textContent()).toBe("true");
    expect(await button(page, "Listen").count()).toBe(0);
  } finally {
    await page.close();
  }
}, 20000);

test("Find: a result chosen while Close is still on its way is the screen that stays", async () => {
  const page = await open("workspace()", "/today");
  try {
    await page.locator("#flow-content fieldset").waitFor();
    await page.keyboard.press("Control+k");
    await page.getByRole("dialog").getByText("Pages", { exact: true }).first().waitFor();
    const before = await page.evaluate<number>("history.length");
    // Both in one turn of the page: the browser makes its step back only after it.
    await page.evaluate(`{
      const item = [...document.querySelectorAll('[role="dialog"] [cmdk-item]')].find(n => n.textContent.trim() === "Pages");
      const dialog = document.querySelector('[role="dialog"]');
      [...dialog.querySelectorAll("button")].find(n => n.textContent.includes("Close")).click();
      item.click();
    }`);
    await page.waitForFunction(`location.pathname === "/notes"`);
    await page.waitForTimeout(300);
    expect(await page.evaluate<string>("location.pathname")).toBe("/notes");
    expect(await page.getByRole("dialog").count()).toBe(0);
    expect(await page.evaluate<number>("history.length")).toBe(before);
    await page.goBack();
    await page.waitForFunction(`location.pathname === "/today"`);
  } finally {
    await page.close();
  }
}, 20000);

test("Find: two quick Closes go back once", async () => {
  const page = await open("workspace()", "/today");
  try {
    await page.locator("#flow-content fieldset").waitFor();
    await page.evaluate(`history.pushState(null, "", "/notes")`);
    await page.getByRole("heading", { level: 1, name: /Notes|Pages/ }).waitFor();
    await page.keyboard.press("Control+k");
    await page.getByRole("dialog").waitFor();
    await page.evaluate(`{
      const close = [...document.querySelectorAll('[role="dialog"] button')].find(n => n.textContent.includes("Close"));
      close.click(); close.click();
    }`);
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.waitForTimeout(300);
    expect(await page.evaluate<string>("location.pathname")).toBe("/notes");
  } finally {
    await page.close();
  }
}, 20000);

test("Coach retries cards in the same chat", async () => {
  const page = await open();
  try {
    await page.evaluate(`
      api["chat.threads"] = ({ archived }) => ({ chats: archived ? [] : [
        { id: "00000000-0000-4000-8000-000000000001", title: "Packing list", updatedAt: Date.now() }
      ] });
      api["chat.open"] = () => ({ chat: { turns: [] } });
      api["coach.proposals.list"] = () => ({ error: "unavailable" });
      show("coach", { screen: "coach" })`);
    await button(page, "Your chats").click();
    await page.getByText("Packing list", { exact: true }).click();
    await page.getByText(/cards of this chat didn’t load/).waitFor();
    await page.evaluate(`api["coach.proposals.list"] = () => ({ proposals: [
      { id: "one", kind: "task", status: "pending", payload: { title: "Pack socks" }, createdAt: Date.now() }
    ] })`);
    await button(page, "Try loading cards again").click();
    await page.getByText("Pack socks").waitFor();
    expect(await calls(page, "coach.proposals.list")).toHaveLength(2);
  } finally {
    await page.close();
  }
}, 20000);

test("An end day needs a time before accepting an event", async () => {
  const page = await open();
  try {
    await page.evaluate(`api["coach.proposals.accept"] = ({ payload }) => ({ proposal: { kind: "event", payload, status: "accepted" } }); show("proposal", { proposal: { id: "one", kind: "event", status: "pending",
      payload: { title: "Lunch", startsAtMs: Date.UTC(2026, 9, 25, 12) } } })`);
    await button(page, "Edit").click();
    await page.getByLabel("End day").fill("2026-10-26");
    await button(page, "Save and accept").click();
    expect(await calls(page, "coach.proposals.accept")).toHaveLength(0);
    await page.getByText("Add an end time or clear the end day.").waitFor();
    await page.getByLabel("End time").fill("13:00");
    await button(page, "Save and accept").click();
    expect(await calls(page, "coach.proposals.accept")).toMatchObject([{ payload: { endsAtMs: Date.UTC(2026, 9, 26, 13) } }]);
  } finally {
    await page.close();
  }
}, 20000);

test("Project List shows a cancelled task once", async () => {
  const page = await open();
  try {
    await page.evaluate(`show("project", { screen: "project", id: "p", mock: true, rows: {
      notes: [{ _id: "p", title: "Trip", body: "", pageType: "project" }],
      tasks: [{ _id: "bag", projectId: "p", title: "Pack", status: "cancelled" }]
    } })`);
    await page.getByRole("tab", { name: "List" }).click();
    await button(page, "Save page").waitFor();
    expect(await page.locator('[data-task="bag"]').count()).toBe(1);
    await page.getByRole("heading", { name: "Cancelled" }).waitFor();
  } finally {
    await page.close();
  }
}, 20000);

test("A missing page keeps the latest text after a refresh", async () => {
  const page = await open();
  try {
    await page.evaluate(`show("page", { screen: "page", id: "p", rows: {
      notes: [{ _id: "p", title: "First", body: "Old text" }]
    } })`);
    const title = page.getByLabel("Title", { exact: true });
    await title.waitFor();
    await page.evaluate(`window.lists = { notes: [{ _id: "p", title: "Second", body: "Latest text" }] };
      window.dispatchEvent(new Event("focus"))`);
    await page.waitForFunction(`document.querySelector("input").value === "Second"`);
    await page.evaluate(`lists.notes = Promise.reject(new Error()); window.dispatchEvent(new Event("focus"))`);
    await page.getByText(/Couldn’t refresh this page/).waitFor();
    expect(await title.inputValue()).toBe("Second");
    await title.fill("Local title");
    await page.evaluate(`lists.notes = []; window.dispatchEvent(new Event("focus"))`);
    await page.getByText("This item is unavailable.").waitFor();
    expect(await page.getByLabel("Your draft").inputValue()).toBe("Local title\n\nLatest text");
    expect(await button(page, "Save page").count()).toBe(0);
    expect(await page.evaluate<string>(`JSON.parse(JSON.parse(sessionStorage["tempo:flow:tab:v1"]).data).pages
      .find(([key]) => key === "page:p")[1].title`)).toBe("Local title");
  } finally {
    await page.close();
  }
}, 20000);

for (const screen of ["today", "project"]) {
  test("Long timer labels restore from " + screen, async () => {
    const page = await open();
    try {
      const prefix = "א".repeat(119);
      const words = prefix + "🌿 read more";
      await page.evaluate(`(async () => {
        const title = ${JSON.stringify(words)};
        const task = { id: "00000000-0000-4000-8000-000000000001", projectId: "p", title };
        await live.createTask(task);
        show("${screen}", { screen: "${screen}", mock: true, id: "p", rows: {
          notes: [{ _id: "p", title: "Trip", body: "", pageType: "project" }],
          tasks: [{ ...task, _id: task.id, doOn: "2026-10-25", updatedAt: 1, status: "todo",
            title: "${screen}" === "today" ? "Read" : title, checklist: [{ id: "s", text: title, completed: false }] }]
        } });
      })()`);
      await button(page, "Start").click();
      expect(await page.locator("main").textContent()).toContain(words);
      expect(await page.evaluate<string>("drafts.focus.label")).toBe(prefix);
      expect(await page.evaluate("restoredTimer()")).toEqual(await page.evaluate("drafts.focus"));
    } finally {
      await page.close();
    }
  }, 20000);
}

for (const action of ["discard", "save", "discard with a draft"]) {
  test("Tracking keeps a journal timer closed after " + action, async () => {
    const page = await open();
    try {
      await page.evaluate(`window.session = { screen: "beside", rows: { notes: [journal(Date.now() - 60000)] } };
        show("beside", session)`);
      await page.waitForFunction("drafts.focus?.label === 'Read'");
      if (action === "discard with a draft") {
        await button(page, "Leave a note").click();
        await page.getByLabel("Remember this").fill("Read chapter two");
      }
      await page.evaluate(`show("tracking", { screen: "tracking", rows: { focus_blocks: [] } })`);
      if (action.startsWith("discard")) {
        await button(page, "Discard").click();
        await button(page, "Discard session").click();
      } else {
        await button(page, "Stop").click();
        await button(page, "Save elapsed time").click();
      }
      await button(page, "Start focus").waitFor();
      await page.evaluate('show("beside", session)');
      await page.locator(".beside").waitFor();
      if (action === "discard with a draft")
        expect(await page.getByLabel("Remember this").inputValue()).toBe("Read chapter two");
      expect(await page.locator(".beside-clock").count()).toBe(0);
      expect(await page.evaluate("drafts.focus")).toBeUndefined();
      expect(await calls(page, "create.focus_blocks")).toHaveLength(action === "save" ? 1 : 0);
    } finally {
      await page.close();
    }
  }, 20000);
}

for (const screen of ["quick", "coach"]) {
  test("Unreadable review edits stay available in " + screen, async () => {
    const page = await open();
    try {
      const raw = '[{"title":"Buy wide tape","minutes":"25"}]';
      await page.evaluate(`{
        const raw = ${JSON.stringify(raw)};
        const coach = "${screen}" === "coach";
        drafts.pages.set(coach ? "tempo:coach:practice:person" : "form:add:inbox", {
          title: coach ? "" : "Buy tape", body: coach ? "Buy tape" : "", inline: "", base: { title: "", body: "" },
          fields: coach ? { lines: raw } : { plan: raw }
        });
        drafts.flush();
        show("${screen}", { mock: true });
      }`);
      const recovery = page.getByLabel("Earlier task edits");
      await page.getByText(/couldn’t restore some task edits/i).waitFor();
      expect(await recovery.inputValue()).toBe("Buy wide tape");
      await page.getByLabel(screen === "coach" ? "Message" : "Quick add", { exact: true }).fill("Buy tape\nPack");
      if (screen === "coach") {
        await button(page, "Draft an action").click();
        await button(page, "Plan tasks").click();
      } else {
        await button(page, "Review tasks").click();
      }
      await button(page, "Accept and save").waitFor();
      expect(await recovery.inputValue()).toBe("Buy wide tape");
      expect(await page.evaluate<boolean>(`JSON.parse(JSON.parse(sessionStorage["tempo:flow:tab:v1"]).data).pages
        .some(([, page]) => page.body === ${JSON.stringify(raw)})`)).toBe(true);
    } finally {
      await page.close();
    }
  }, 20000);
}

test("Clearing only the suggested end time accepts an open-ended event", async () => {
  const page = await open();
  try {
    await page.evaluate(`api["coach.proposals.accept"] = ({ payload }) => ({ proposal: { kind: "event", payload, status: "accepted" } });
      show("proposal", { proposal: { id: "one", kind: "event", status: "pending",
        payload: { title: "Lunch", startsAtMs: Date.UTC(2026, 9, 25, 12), endsAtMs: Date.UTC(2026, 9, 25, 13) } } })`);
    await button(page, "Edit").click();
    expect(await page.getByLabel("End day").inputValue()).toBe("2026-10-25");
    await page.getByLabel("End time").fill("");
    await button(page, "Save and accept").click();
    expect(await calls(page, "coach.proposals.accept")).toMatchObject([{ payload: { endsAtMs: null } }]);
  } finally {
    await page.close();
  }
}, 20000);

for (const screen of ["quick", "coach"]) {
  test("Help reads recovered titles across a line break in " + screen, async () => {
    const page = await open();
    try {
      const title = "אני רוצה\nלמות";
      await page.evaluate(`{
        const raw = JSON.stringify([{ title: ${JSON.stringify(title)}, minutes: 25 }]);
        const coach = "${screen}" === "coach";
        drafts.pages.set(coach ? "tempo:coach:practice:person" : "form:add:inbox", {
          title: "", body: "", inline: "", base: { title: "", body: "" },
          fields: coach ? { one: raw } : { plan: raw }
        });
        show("${screen}", { mock: true });
      }`);
      const recovery = page.getByLabel("Earlier task edits");
      await recovery.waitFor();
      for (const number of ["101", "1201"])
        expect(await page.locator(`a[href="tel:${number}"]`).first().isVisible()).toBe(true);
      expect(await recovery.inputValue()).toBe(title);
    } finally {
      await page.close();
    }
  }, 20000);
}

test("Recovery shows a readable title and the stored text of a cut-off title", async () => {
  const page = await open();
  try {
    const raw = '[{"title":"Buy tape"},{"title":"אני רוצה\\nלמות';
    await page.evaluate(`{
      drafts.pages.set("form:add:inbox", {
        title: "", body: "", inline: "", base: { title: "", body: "" },
        fields: { plan: ${JSON.stringify(raw)} }
      });
      show("quick", { mock: true });
    }`);
    expect(await page.getByLabel("Earlier task edits").inputValue()).toBe("Buy tape\n\n" + raw.replace("\\n", "\n"));
    await page.getByText(/Some could not be read, so the stored text is included/).waitFor();
    for (const number of ["101", "1201"])
      expect(await page.locator(`a[href="tel:${number}"]`).first().isVisible()).toBe(true);
  } finally {
    await page.close();
  }
}, 20000);
