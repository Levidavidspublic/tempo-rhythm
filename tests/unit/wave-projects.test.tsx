// Tests of the projects area: four views, the next small step, the board, and the two dates.
import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { SQL } from "bun";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { Drafts, openDrafts } from "../../apps/web/components/flow/Pages";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { StepAnswer, Tasks } from "../../apps/web/components/flow/Tasks";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { operations } from "../../apps/web/lib/insforge/flow/operations";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { failureCodes, type Row, type Tables } from "../../apps/web/lib/insforge/flow/contract";
import {
  boardColumn,
  dateWords,
  leftover,
  nextStep,
  planPatch,
  progressWords,
  readView,
  rememberView,
  weekGroups,
  weekLabel,
} from "../../apps/web/lib/projects/board";
import { matches } from "../../apps/web/lib/projects/match";
import { cardHasFocus, dragEnded, samePointer } from "../../apps/web/lib/projects/board";
import * as insforge from "../../apps/web/lib/insforge/client";
import { createTask, liveStore, loadExtras, memoryStore, readTask, saveNote, saveTask, shownVersion } from "../../apps/web/lib/projects/store";
import {
  settleQuickAdd,
  type OpenSend,
} from "../../apps/web/lib/projects/send";

const ROOT = join(import.meta.dir, "../..");
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const PROJECT = "00000000-0000-4000-8000-0000000000bb";
const RESTING = "00000000-0000-4000-8000-0000000000cc";
const cal = calendar("UTC");
const TODAY = "2026-12-25";
const FRIDAY = "2026-12-25";
const LAST_FRIDAY = "2026-12-18";

type Task = Row<"tasks">;
type Note = Row<"notes">;

const task = (over: Partial<Task> & { title: string }): Task =>
  ({
    _id: over._id ?? crypto.randomUUID(),
    createdAt: 1,
    updatedAt: 10,
    status: "todo",
    priority: "medium",
    projectId: PROJECT,
    projectName: "Kitchen",
    ...over,
  }) as Task;

const note = (over: Partial<Note> & { title: string; _id: string }): Note =>
  ({
    createdAt: 1,
    updatedAt: 10,
    body: "",
    pageType: "project",
    ...over,
  }) as Note;

describe("the words and the next step", () => {
  test("the next small step is the one in Doing now, else the first to do", () => {
    const doing = task({ title: "Measure the wall", status: "in_progress" });
    const todo = task({ title: "Buy tape" });
    expect(nextStep([todo, doing], {})?._id).toBe(doing._id);
    expect(nextStep([todo], {})?._id).toBe(todo._id);
    expect(nextStep([task({ title: "Done", status: "done" })], {})).toBeUndefined();
  });
  test("a waiting task is not the next step while something else can start", () => {
    const wait = task({ title: "Paint from the shop" });
    const todo = task({ title: "Cover the floor" });
    expect(nextStep([wait, todo], { [wait._id]: { waitingFor: "the shop" } })?._id).toBe(todo._id);
  });
  test("board columns follow status and who it waits for", () => {
    expect(boardColumn(task({ title: "A" }), {})).toBe("todo");
    expect(boardColumn(task({ title: "B", status: "in_progress" }), {})).toBe("doing");
    expect(boardColumn(task({ title: "C" }), { waitingFor: "Sam" })).toBe("waiting");
    expect(boardColumn(task({ title: "D", status: "done" }), { waitingFor: "Sam" })).toBe("done");
    expect(boardColumn(task({ title: "E", status: "cancelled" }), {})).toBe("cancelled");
  });
  test("progress is said in words beside the bar", () => {
    expect(progressWords(5, 12)).toBe("5 of 12 steps");
    expect(progressWords(0, 0)).toBe("0 of 0 steps");
  });
  test("planned and due use different words, and a weekday is a word", () => {
    expect(dateWords({ doOn: FRIDAY, dueAt: null, today: TODAY, cal })).toContain("planned for Friday");
    expect(dateWords({ doOn: null, dueAt: cal.at(FRIDAY), today: TODAY, cal })).toContain("must be done by Friday");
    expect(dateWords({ doOn: FRIDAY, dueAt: cal.at("2026-12-26"), today: TODAY, cal })).toMatch(
      /planned for Friday.*must be done by/
    );
  });
  test("an old planned day reads as was planned for, and only a passed deadline is past", () => {
    expect(dateWords({ doOn: LAST_FRIDAY, dueAt: null, today: TODAY, cal, open: true })).toContain(
      "was planned for Friday"
    );
    expect(dateWords({ doOn: LAST_FRIDAY, dueAt: null, today: TODAY, cal, open: true })).toContain("left over");
    expect(dateWords({ doOn: null, dueAt: cal.at(LAST_FRIDAY), today: TODAY, cal, open: true })).toContain(
      "the date was Friday"
    );
    expect(dateWords({ doOn: LAST_FRIDAY, dueAt: cal.at("2026-12-30"), today: TODAY, cal, open: true })).not.toMatch(
      /the date was/
    );
    expect(dateWords({ doOn: LAST_FRIDAY, dueAt: null, today: TODAY, cal, open: true })).not.toMatch(
      /overdue|late|behind/i
    );
  });
  test("planning sets the day to work on it, never the deadline", () => {
    expect(planPatch("do", FRIDAY)).toEqual({ doOn: FRIDAY });
    expect(planPatch("do", FRIDAY)).not.toHaveProperty("dueAt");
    expect(planPatch("due", FRIDAY)).toEqual({ dueAt: FRIDAY });
    expect(planPatch("due", FRIDAY)).not.toHaveProperty("doOn");
  });
  test("dates group by week, and leftover is every unfinished task that is not a passed deadline", () => {
    const groups = weekGroups(
      [
        { id: "1", doOn: "2026-12-25", dueAt: null },
        { id: "2", doOn: "2026-12-28", dueAt: null },
        { id: "3", doOn: null, dueAt: cal.at("2026-12-18") },
      ],
      TODAY,
      1
    );
    expect(groups.map((g) => g.week)).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
    const local = calendar("Asia/Jerusalem");
    for (const [today, doOn, monday] of [
      ["2026-12-27", "2026-12-28", "2026-12-21"],
      ["2026-12-28", "2026-12-27", "2026-12-28"],
    ]) {
      const row = { id: "due today", doOn, dueAt: local.at(today, "00:15") };
      expect(weekGroups([row], today, 1, local)).toEqual([{ week: monday, ids: [row.id] }]);
    }
    const undated = weekGroups([{ id: "4", doOn: null, dueAt: null }], TODAY, 1);
    expect(undated).toEqual([{ week: "none", ids: ["4"] }]);
    expect(weekLabel("none", TODAY)).toBe("No day yet");
    expect(weekLabel(undated[0].week, TODAY)).not.toBe("This week");
    expect(leftover({ status: "todo", doOn: LAST_FRIDAY, dueAt: null }, TODAY, cal)).toBe(true);
    expect(leftover({ status: "todo", doOn: null, dueAt: cal.at(LAST_FRIDAY) }, TODAY, cal)).toBe(false);
    expect(leftover({ status: "done", doOn: LAST_FRIDAY, dueAt: null }, TODAY, cal)).toBe(false);
  });
  test("the last view is remembered on this device, and a bad value is ignored", () => {
    const mem = new Map<string, string>();
    const store = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    rememberView(PROJECT, "board", store);
    expect(readView(PROJECT, store)).toBe("board");
    rememberView(PROJECT, "nope" as "board", store);
    expect(readView(PROJECT, store)).toBe("board");
    expect(readView("other", store)).toBe("next");
  });
  test("column keys work only when the card itself has the focus", () => {
    const card = { id: "card" };
    const field = { id: "field" };
    expect(cardHasFocus(card, card)).toBe(true);
    expect(cardHasFocus(field, card)).toBe(false);
  });
  test("a drag ends on cancel, scroll, or a lift outside, and a later pointer is not the same drag", () => {
    expect(dragEnded({ type: "pointercancel" })).toBe(true);
    expect(dragEnded({ type: "scroll" })).toBe(true);
    expect(dragEnded({ type: "pointerup", overColumn: false })).toBe(true);
    expect(dragEnded({ type: "pointerup", overColumn: true })).toBe(false);
    expect(samePointer(7, 7)).toBe(true);
    expect(samePointer(7, 8)).toBe(false);
    expect(samePointer(7, null)).toBe(false);
  });
  test("a task still belongs to an old project by id, slug or name", () => {
    const project = note({ _id: PROJECT, title: "Kitchen Repaint" });
    expect(matches(task({ title: "A", projectId: PROJECT }), project)).toBe(true);
    expect(matches(task({ title: "B", projectId: "kitchen-repaint" }), project)).toBe(true);
    expect(matches(task({ title: "C", projectId: null, projectName: "Kitchen Repaint" }), project)).toBe(true);
    expect(matches(task({ title: "D", projectId: "other" }), project)).toBe(false);
  });
});

describe("the screens", () => {
  const draw = (view: Partial<View> & { rows: Tables }, drafts = openDrafts(null)) => {
    const { client, account } = practice();
    const noop = () => {};
    const full: View = {
      screen: "projects",
      uid: account.user.id,
      id: "",
      account,
      client,
      mock: true,
      cal,
      day: TODAY,
      device: { plainMode: false, reducedMotion: true, largeText: false, readingMode: false },
      prefs: {},
      answers: {},
      setFocus: noop,
      memoryReview: [],
      setMemoryReview: noop,
      draft: "",
      connection: null,
      queue: [],
      answer: noop,
      run: noop,
      exit: noop,
      toggle: noop,
      go: noop,
      setDraft: noop,
      refreshAccount: async () => {},
      preferences: async () => {},
      ...operations(client, account.user.id, noop),
      ...view,
    };
    return renderToStaticMarkup(createElement(Context.Provider, { value: full }, createElement(Drafts.Provider, { value: drafts }, createElement(Tasks))));
  };
  const emptyRows = {
    tasks: [],
    notes: [],
    user_preferences: [],
  } as unknown as Tables;

  test("a restored inbox send has Check and Discard and follows planner discard and account isolation", () => {
    const drafts = openDrafts(null);
    drafts.pages.set("form:add:inbox", {
      title: "Waiting", body: "", inline: "", base: { title: "", body: "" },
      fields: { id: crypto.randomUUID(), doOn: "2026-12-28" },
    });
    const screen = (uid: string) => draw({ screen: "tasks", rows: emptyRows, uid }, uid === A ? drafts : openDrafts(null));
    const locked = screen(A);
    expect(locked).toContain("Waiting");
    expect(locked).toContain("2026-12-28");
    expect(locked).toContain(">Check<");
    expect(locked).toContain(">Discard<");
    expect(locked).toContain("The task may have been saved.");
    expect(locked).not.toContain("Discard draft");
    expect(locked).not.toContain(">Add task<");
    expect(screen(B)).not.toContain("Waiting");
    drafts.clear();
    expect(screen(A)).not.toContain("Waiting");
    expect(screen(A)).toContain(TODAY);
  });
  test("an expired send renders its warning beside the restored words and day", () => {
    const drafts = openDrafts(null);
    drafts.pages.set("form:add:inbox", {
      title: "Waiting", body: "", inline: "", base: { title: "", body: "" },
      fields: { expired: "yes", doOn: "2026-12-28" },
    });
    const form = draw({ screen: "tasks", rows: emptyRows }, drafts);
    expect(form).toContain("We could not confirm that Waiting was saved. Look in your list before you add it again.");
    expect(form).toContain("2026-12-28");
    expect(form).toContain("Discard draft");
    const draft = drafts.pages.get("form:add:inbox")!;
    draft.fields = { ...draft.fields, id: crypto.randomUUID() };
    const retry = draw({ screen: "tasks", rows: emptyRows }, drafts);
    expect(retry).toContain("We could not confirm that Waiting was saved.");
    expect(retry).toContain(">Discard<");
  });
  test("an empty list says one useful sentence and offers one button", () => {
    const html = draw({ rows: emptyRows, screen: "projects" });
    expect(html).toMatch(/project/i);
    expect(html).toContain("+ New");
    expect(html.split("+ New").length - 1).toBe(1);
    expect(html).not.toMatch(/overdue|lazy|you failed|behind/i);
  });
  test("the list shows the next step, and Resting for a project on hold", () => {
    memoryStore.reset();
    memoryStore.note(RESTING, { restingAt: 1 });
    const html = draw({
      screen: "projects",
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" }), note({ _id: RESTING, title: "Ukulele" })],
        tasks: [task({ title: "Measure the wall", status: "in_progress" })],
      } as unknown as Tables,
    });
    expect(html).toContain("Kitchen");
    expect(html).toContain("Measure the wall");
    expect(html).toContain("Resting");
    expect(html).toContain("Ukulele");
    expect(html).toContain("of");
    expect(html).toContain("steps");
    expect(html).toContain("+ New");
    expect(html).toContain("primary");
  });
  test("one project has four views, and the next step sits at the top with Start and I'm stuck", () => {
    memoryStore.reset();
    const html = draw({
      screen: "project",
      id: PROJECT,
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" })],
        tasks: [
          task({ title: "Buy tape" }),
          task({ title: "Measure the wall", status: "in_progress" }),
        ],
      } as unknown as Tables,
    });
    for (const words of ["Next step", "List", "Board", "Dates", "Start", "stuck", "Measure the wall"])
      expect(html).toContain(words);
    expect(html.indexOf("Measure the wall")).toBeLessThan(html.indexOf("Buy tape"));
    expect(html).toContain('data-slot="tabs"');
    expect(html).toContain('data-slot="progress"');
    expect(html).not.toMatch(/<progress[\s>]/);
    expect(html).toContain("Buy tape");
    expect(html).toContain("Kitchen");
    expect(html.indexOf("Project")).toBeLessThan(html.indexOf("Kitchen"));
  });
  test("an empty board offers Add a task", () => {
    memoryStore.reset();
    const html = draw({
      screen: "board",
      id: PROJECT,
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" })],
        tasks: [],
      } as unknown as Tables,
    });
    expect(html).toContain("Add a task");
    const source = readFileSync(join(ROOT, "apps/web/components/projects/Projects.tsx"), "utf8");
    expect(source).toMatch(/wantAdd[\s\S]*\[name=task\]/);
    expect(source).toMatch(/requestAnimationFrame|queueMicrotask/);
  });
  test("List shows the tasks, and Dates uses the shared day picker", () => {
    const source = readFileSync(join(ROOT, "apps/web/components/projects/Projects.tsx"), "utf8");
    expect(source).toContain("DatePicker");
    expect(source).toContain('value="list"');
    expect(source).toMatch(/TabsContent value="list"[\s\S]*TaskRow/);
    expect(source).not.toMatch(/type="date"/);
    expect(source).toContain("+ New");
    expect(source).toMatch(/cardHasFocus|e\.target === e\.currentTarget/);
    expect(source).toMatch(/<QuickAdd project=\{project\}/);
    expect(source).not.toMatch(/hold\.versions\[id\] \?\?/);
    const tasks = readFileSync(join(ROOT, "apps/web/components/flow/Tasks.tsx"), "utf8");
    expect(tasks).toMatch(/addTask|createTask/);
    expect(tasks).not.toMatch(/await saveTask\(live, id, seen, \{ doOn: planned \}\)/);
    const store = readFileSync(join(ROOT, "apps/web/lib/projects/store.ts"), "utf8");
    expect(store).toMatch(/createTask/);
    expect(store).toMatch(/do_on/);
    expect(store).toMatch(/readTask/);
    expect(tasks).toMatch(/settleQuickAdd|readSend/);
    expect(source).toMatch(/import \{[^}]*QuickAdd[^}]*\} from "\.\.\/flow\/Tasks"/);
    expect(tasks + source).not.toContain("Add as a new task");
    const css = readFileSync(join(ROOT, "apps/web/components/flow/areas/projects.css"), "utf8");
    expect(css).toMatch(/projects-drag[\s\S]*touch-action:\s*none/);
    expect(css).toMatch(/@media \(min-width: 900px\)[\s\S]*projects-dates[\s\S]*grid-template-columns/);
    expect(source).toMatch(/elementFromPoint/);
    expect(source).toMatch(/setPointerCapture/);
    expect(source).toMatch(/waitingFor[\s\S]*!==|who !==/);
  });
  test("the board has four columns, a menu and a keyboard way, and Waiting for can name who", () => {
    memoryStore.reset();
    const wait = task({ title: "Paint from the shop" });
    memoryStore.task(wait._id, { waitingFor: "the shop" });
    const html = draw({
      screen: "board",
      id: PROJECT,
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" })],
        tasks: [
          task({ title: "Buy tape" }),
          task({ title: "Measure the wall", status: "in_progress" }),
          wait,
          task({ title: "Choose the colour", status: "done" }),
        ],
      } as unknown as Tables,
    });
    for (const words of ["To do", "Doing now", "Waiting for", "Done", "the shop", "Move"])
      expect(html).toContain(words);
    expect(html).toContain("Next small step");
    expect(html).not.toContain("Cancelled");
  });
  test("Dates says planned and due in different words, by week, with no red and no overdue count", () => {
    memoryStore.reset();
    const planned = task({ title: "Cover the floor" });
    const due = task({ title: "Pay the shop", dueAt: cal.at(FRIDAY) });
    const old = task({ title: "Sand the door" });
    memoryStore.task(planned._id, { doOn: FRIDAY });
    memoryStore.task(old._id, { doOn: LAST_FRIDAY });
    const html = draw({
      screen: "project",
      id: PROJECT,
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" })],
        tasks: [planned, due, old],
      } as unknown as Tables,
    });
    // The default view is Next step; Dates words are covered by dateWords. The screen still offers Dates.
    expect(html).toContain("Dates");
    expect(html).not.toMatch(/overdue|#[0-9a-f]{3,8}|text-destructive|\blate\b/i);
  });
  test("Dates puts a task with no day in No day yet, not in This week", () => {
    memoryStore.reset();
    const loose = task({ title: "Find the cloth" });
    memoryStore.task(loose._id, { doOn: null, dueAt: null });
    const html = draw({
      screen: "project",
      id: PROJECT,
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" })],
        tasks: [loose],
      } as unknown as Tables,
    });
    expect(html).toContain("Dates");
    const source = readFileSync(join(ROOT, "apps/web/lib/projects/board.ts"), "utf8");
    expect(source).toContain("No day yet");
    expect(weekLabel("none", TODAY)).toBe("No day yet");
  });
  test("an old project and a cancelled task still show, and nothing is lost when a project rests", () => {
    memoryStore.reset();
    memoryStore.note(PROJECT, { restingAt: 5 });
    const cancelled = task({ title: "Old idea", status: "cancelled" });
    const html = draw({
      screen: "project",
      id: PROJECT,
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" })],
        tasks: [cancelled, task({ title: "Keep going" })],
      } as unknown as Tables,
    });
    expect(html).toContain("Kitchen");
    expect(html).toContain("Keep going");
    expect(html).toContain("Wake");
    const list = draw({
      screen: "project",
      id: PROJECT,
      rows: {
        ...emptyRows,
        notes: [note({ _id: PROJECT, title: "Kitchen" })],
        tasks: [cancelled, task({ title: "Keep going" })],
      } as unknown as Tables,
    });
    expect(list).toContain("Old idea");
  });
  test("uses the shared parts and calm words only", () => {
    for (const file of [
      "components/projects/Projects.tsx",
      "components/flow/areas/projects.css",
      "lib/projects/board.ts",
    ]) {
      const source = readFileSync(join(ROOT, "apps/web", file), "utf8");
      expect(source, file).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|<button|<textarea|<progress/);
      expect(source, file).not.toMatch(/overdue|lazy|you failed|you forgot|behind/i);
    }
  });
});

describe("quick add and the shown version", () => {
  test("quick add writes the task and its day together, and a retry keeps the same id", async () => {
    memoryStore.reset();
    const id = "00000000-0000-4000-8000-0000000000aa";
    const first = await createTask(memoryStore.live(A), {
      id,
      title: "Retry",
      doOn: FRIDAY,
      projectId: PROJECT,
      projectName: "Kitchen",
    });
    expect(first).toMatchObject({ id, doOn: FRIDAY });
    const again = await createTask(memoryStore.live(A), {
      id,
      title: "Retry",
      doOn: FRIDAY,
      projectId: PROJECT,
      projectName: "Kitchen",
    });
    expect(again.id).toBe(id);
    const rows = (await memoryStore.live(A).tasks()).filter((row) => row.id === id);
    expect(rows).toHaveLength(1);
    expect(memoryStore.task(id)).toMatchObject({ doOn: FRIDAY, dueAt: null });
  });
  test("an open send stays with the draft and settles without a second row", async () => {
    memoryStore.reset();
    const send: OpenSend = { id: crypto.randomUUID(), title: "Retry", doOn: FRIDAY, projectId: PROJECT };
    const live = memoryStore.live(A);
    const look = (id: string) => readTask(live, id);
    let writes = 0;
    const create = (input: OpenSend) => {
      writes++;
      return createTask(live, input);
    };
    const check = () => settleQuickAdd({ send, check: true, look, create });
    expect(await check()).toEqual({ kind: "saved" });
    expect(await live.tasks()).toHaveLength(1);
    expect(await live.task(send.id)).toMatchObject(send);
    expect(await readTask(memoryStore.live(B), send.id)).toBeFalsy();
    expect(await check()).toEqual({ kind: "saved" });
    expect(await live.tasks()).toHaveLength(1);
    expect(writes).toBe(1);

    // Only the original send can be retried. Later changes belong to the saved task.
    await saveTask(live, send.id, 1, { title: "Retry new", doOn: "2026-12-29" });
    expect(await check()).toEqual({ kind: "saved" });
    expect(await live.task(send.id)).toMatchObject({ title: "Retry new", doOn: "2026-12-29", updatedAt: 2 });
    expect(await live.tasks()).toHaveLength(1);
    memoryStore.task(send.id, { title: "Someone else", projectId: null, updatedAt: 9, userId: A });
    expect(await check()).toEqual({ kind: "saved" });
    expect(await live.task(send.id)).toMatchObject({ title: "Someone else", projectId: null, updatedAt: 9 });
    expect(writes).toBe(1);
  });
  test("an unavailable lookup never permits a new insert or a success message", async () => {
    let writes = 0;
    const send = { id: crypto.randomUUID(), title: "Offline", doOn: TODAY, projectId: null };
    const result = await settleQuickAdd({
      send, check: true, look: async () => { throw new Error("offline"); },
      create: async () => writes++,
    });
    expect(result.kind).toBe("unknown");
    expect(writes).toBe(0);
  });
  test("no POST failure releases the send", async () => {
    const send = { id: crypto.randomUUID(), title: "Retry", doOn: TODAY, projectId: null };
    for (const code of ["validation", "rate-limit", "unavailable", "unconfirmed"]) {
      const result = await settleQuickAdd({
        send, check: false, look: async () => false, create: async () => { throw { code }; },
      });
      expect(result.kind).toBe("unknown");
    }
  });
  for (const status of [429, 400]) {
    test(status === 429 ? "a second delivery throttled after commit keeps one ID" : "a lasting 400 stays unconfirmed across checks", async () => {
      const send = { id: crypto.randomUUID(), title: "Keep me", doOn: TODAY, projectId: null };
      const deliveries: string[] = [];
      const rows = new Set<string>();
      const database = {
        from: () => ({
          insert: ({ id }: OpenSend) => ({ select: async () => {
            if (status === 429) {
              deliveries.push(id);
              rows.add(id);
            }
            deliveries.push(id);
            return { status, error: {} };
          } }),
          select: () => ({ eq: (_: string, id: string) => ({ eq: async () =>
            ({ status: 200, data: rows.has(id) ? [{ id }] : [] }) }) }),
        }),
      };
      const getter = spyOn(insforge, "default").mockReturnValue({ database } as ReturnType<typeof insforge.default>);
      try {
        const live = liveStore(A, false);
        const submit = (check: boolean) => settleQuickAdd({
          send, check, look: (id) => readTask(live, id), create: (input) => createTask(live, input),
        });
        if (status === 429) {
          expect(await submit(false)).toMatchObject({ kind: "unknown", message: "I couldn't check yet. Try Check again in a moment." });
          expect(await submit(true)).toEqual({ kind: "saved" });
          expect(deliveries).toEqual([send.id, send.id]);
          expect([...rows]).toEqual([send.id]);
        } else {
          for (const check of [false, true, true, true]) {
            expect(await submit(check)).toMatchObject({ kind: "unknown", message: "I can't tell yet if this was saved." });
          }
          expect(deliveries).toEqual(Array(4).fill(send.id));
          expect(rows.size).toBe(0);
        }
      } finally { getter.mockRestore(); }
    });
  }
  for (const status of [409, 400]) {
    for (const response of [429, 400, 401, 403, 404, 409, 422, 500, 502, 503, 504, "timeout", "unreadable", "wrong ID", "empty"]) {
      test(`first POST ${status} then receipt lookup ${response} keeps the send unconfirmed`, async () => {
        const send = { id: crypto.randomUUID(), title: "Twice delivered", doOn: TODAY, projectId: null };
        const calls: string[] = [];
        const database = {
          from() {
            return {
              insert() {
                calls.push("insert");
                return { select: async () => ({ status, error: { code: "23505" } }) };
              },
              select() {
                calls.push("lookup");
                return { eq: () => ({ eq: async () => {
                  if (response === "timeout") throw new Error("timeout");
                  if (response === "unreadable") return { status: 200, data: "<html>" };
                  if (response === "wrong ID") return { status: 200, data: [{ id: crypto.randomUUID() }] };
                  if (response === "empty") return { status: 200, data: [] };
                  return { status: response, error: {} };
                } }) };
              },
            };
          },
        };
        const getter = spyOn(insforge, "default").mockReturnValue({ database } as ReturnType<typeof insforge.default>);
        try {
          const live = liveStore(A, false);
          const result = await settleQuickAdd({
            send, check: false, look: (id) => readTask(live, id), create: (input) => createTask(live, input),
          });
          expect(calls).toEqual(["insert", "lookup"]);
          expect(result.kind).toBe("unknown");
          if (response === 429) expect(result).toMatchObject({
            kind: "unknown", message: "I couldn't check yet. Try Check again in a moment.",
          });
        } finally { getter.mockRestore(); }
      });
    }
  }
  test("a denied task request followed by a failed account check keeps the send", async () => {
    const send = { id: crypto.randomUUID(), title: "Keep it", doOn: TODAY, projectId: null };
    for (const code of ["rate-limit", "unavailable", "validation"]) {
      let verified = false;
      const result = await settleQuickAdd({
        send, check: true,
        look: async () => { throw { code: "session" }; },
        create: async () => { throw new Error("unexpected write"); },
        refreshAccount: async () => { verified = true; throw { code }; },
      });
      expect(verified).toBe(true);
      expect(result.kind).toBe("unknown");
    }
  });
  for (const code of failureCodes) {
    for (const phase of ["lookup", "retry"]) {
      test(`check keeps the original send or reports lost access on ${phase} error ${code}`, async () => {
        const send = { id: crypto.randomUUID(), title: "Still sending", doOn: TODAY, projectId: null };
        const error = { code };
        const reads: string[] = [];
        const writes: OpenSend[] = [];
        let verified = false;
        const result = settleQuickAdd({
          send, check: true,
          refreshAccount: async () => { verified = true; throw error; },
          look: async (id) => {
            reads.push(id);
            if (phase === "lookup") throw error;
            return false;
          },
          create: async (input) => {
            writes.push(input);
            throw error;
          },
        });
        if (["session", "approval", "forbidden"].includes(code)) {
          await expect(result).rejects.toBe(error);
          expect(verified).toBe(true);
        } else {
          const answer = await result;
          expect(answer.kind).toBe("unknown");
          if (code === "rate-limit") expect(answer).toMatchObject({
            message: "I couldn't check yet. Try Check again in a moment.",
          });
        }
        expect(reads).toEqual([send.id]);
        expect(writes).toEqual(phase === "lookup" ? [] : [send]);
      });
    }
  }
  test("the version sent is the one on the task as shown, not an older cache", () => {
    expect(shownVersion(20, 10)).toBe(20);
    expect(shownVersion(20, undefined)).toBe(20);
    expect(shownVersion(10, 20)).toBe(10);
  });
});

describe("saving with a version", () => {
  test("a matching version saves, a stale version is refused, and the row stays as it was", async () => {
    memoryStore.reset();
    const row = task({ title: "Buy tape", updatedAt: 10 });
    memoryStore.task(row._id, { status: "todo", updatedAt: 10, userId: A });
    const first = await saveTask(memoryStore.live(A), row._id, 10, { status: "in_progress" });
    expect(first).toMatchObject({ status: "in_progress" });
    await expect(saveTask(memoryStore.live(A), row._id, 10, { status: "done" })).rejects.toMatchObject({
      code: "stale",
    });
    expect(memoryStore.task(row._id)?.status).toBe("in_progress");
  });
  test("account b never reads or changes account a's rows", async () => {
    memoryStore.reset();
    const row = task({ title: "Secret", updatedAt: 3 });
    memoryStore.task(row._id, { status: "todo", updatedAt: 3, userId: A, waitingFor: "Sam" });
    memoryStore.note(PROJECT, { restingAt: null, updatedAt: 3, userId: A });
    expect(await memoryStore.live(B).tasks()).toEqual([]);
    await expect(saveTask(memoryStore.live(B), row._id, 3, { status: "done" })).rejects.toMatchObject({
      code: "missing",
    });
    await expect(saveNote(memoryStore.live(B), PROJECT, 3, { restingAt: 9 })).rejects.toMatchObject({
      code: "missing",
    });
    expect(memoryStore.task(row._id)?.status).toBe("todo");
  });
  test("planning writes do_on and leaves due_at alone; Must be done by writes due_at", async () => {
    memoryStore.reset();
    const row = task({ title: "Cover the floor", updatedAt: 4, dueAt: null });
    memoryStore.task(row._id, { status: "todo", updatedAt: 4, userId: A, dueAt: null, doOn: null });
    await saveTask(memoryStore.live(A), row._id, 4, { doOn: FRIDAY });
    expect(memoryStore.task(row._id)).toMatchObject({ doOn: FRIDAY, dueAt: null });
    const seen = memoryStore.task(row._id)!.updatedAt;
    await saveTask(memoryStore.live(A), row._id, seen, { dueAt: cal.at(FRIDAY) });
    expect(memoryStore.task(row._id)?.dueAt).toBe(cal.at(FRIDAY));
    expect(memoryStore.task(row._id)?.doOn).toBe(FRIDAY);
  });
});

const pg = [process.env.PG_BIN, "/usr/lib/postgresql/16/bin", "/usr/lib/postgresql/17/bin"].find(
  (bin) => bin && existsSync(join(bin, "initdb"))
);
describe.skipIf(!pg)("saved state on a real local Postgres", () => {
  const home = mkdtempSync(join(tmpdir(), "wave-projects-"));
  const port = Number(process.env.TEMPO_WALK_PG_PORT || 55533);
  const command = (tool: string, ...args: string[]) => {
    const { success, stderr } = Bun.spawnSync([join(pg!, tool), ...args], { stdout: "ignore", stderr: "pipe" });
    if (!success) throw Error(`${tool}: ${stderr}`);
  };
  let db: SQL;
  const connect = (max = 4) =>
    new SQL({ adapter: "postgres", path: `${home}/.s.PGSQL.${port}`, username: "postgres", database: "postgres", max });
  beforeAll(async () => {
    command("initdb", "-D", `${home}/data`, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
    command("pg_ctl", "-D", `${home}/data`, "-l", `${home}/log`, "-o", `-k '${home}' -h '' -p ${port} -c fsync=off`, "-w", "start");
    const setup = connect(1);
    await setup.unsafe(readFileSync(join(ROOT, "scripts/insforge-local/stub.sql"), "utf8")).simple();
    await setup`set role project_admin`;
    for (const file of readdirSync(join(ROOT, "insforge/migrations")).filter((f) => f.endsWith(".sql")).sort())
      await setup.unsafe(readFileSync(join(ROOT, "insforge/migrations", file), "utf8")).simple();
    await setup`reset role`;
    for (const id of [A, B]) {
      await setup`insert into auth.users(id, email, email_verified) values (${id}, ${`${id}@example.invalid`}, true)`;
      await setup`update public.account_gate set approval_status = 'approved', is_active = true where user_id = ${id}`;
    }
    await setup.unsafe(readFileSync(join(ROOT, "insforge/tests/projects-wave4.sql"), "utf8")).simple();
    await setup`select pg_temp.seed_projects(${A}, ${B})`;
    await setup.close();
    db = connect();
  }, 60_000);
  afterAll(async () => {
    await db?.close();
    command("pg_ctl", "-D", `${home}/data`, "-m", "immediate", "stop");
    rmSync(home, { recursive: true });
  });

  test("the new columns exist, old rows keep working, and a rest can be woken", async () => {
    const [cols] = await db`select
      exists(select 1 from information_schema.columns where table_name='tasks' and column_name='waiting_for') as waiting,
      exists(select 1 from information_schema.columns where table_name='tasks' and column_name='do_on') as planned,
      exists(select 1 from information_schema.columns where table_name='notes' and column_name='resting_at') as resting`;
    expect(cols).toMatchObject({ waiting: true, planned: true, resting: true });
    const [old] = await db`select title, status, due_at, do_on, waiting_for from tasks where user_id = ${A} and title = 'Old task'`;
    expect(old).toMatchObject({ title: "Old task", status: "todo", waiting_for: null });
    await db`update notes set resting_at = 1, updated_at = updated_at + 1 where user_id = ${A} and title = 'Kitchen'`;
    const [held] = await db`select resting_at from notes where user_id = ${A} and title = 'Kitchen'`;
    expect(Number(held.resting_at)).toBe(1);
    await db`update notes set resting_at = null, updated_at = updated_at + 1 where user_id = ${A} and title = 'Kitchen'`;
    const [awake] = await db`select resting_at, title from notes where user_id = ${A} and title = 'Kitchen'`;
    expect(awake).toMatchObject({ resting_at: null, title: "Kitchen" });
  });
  test("a versioned move saves, a second writer with the old version changes nothing, and account b sees nothing", async () => {
    const [row] = await db`select id, updated_at, status, do_on, due_at from tasks where user_id = ${A} and title = 'Buy tape'`;
    const seen = Number(row.updated_at);
    const moved = await db`update tasks set status = 'in_progress', updated_at = ${seen + 1}
      where id = ${row.id} and user_id = ${A} and updated_at = ${seen} returning status, updated_at`;
    expect(moved).toHaveLength(1);
    const stale = await db`update tasks set status = 'done', updated_at = ${seen + 2}
      where id = ${row.id} and user_id = ${A} and updated_at = ${seen} returning id`;
    expect(stale).toHaveLength(0);
    const [now] = await db`select status from tasks where id = ${row.id}`;
    expect(now.status).toBe("in_progress");
    await db.begin(async tx => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claim.sub', ${B}, true), set_config('request.jwt.claim.role', 'authenticated', true)`;
      expect(await tx`select id from tasks where user_id = ${B} and title = 'Other secret'`).toHaveLength(1);
      const seenByB = await tx`select id from tasks where user_id = ${A}`;
      expect(seenByB).toHaveLength(0);
      const changed = await tx`update tasks set status = 'done' where id = ${row.id} returning id`;
      expect(changed).toHaveLength(0);
    });
  });
  test("planning writes do_on and never due_at", async () => {
    const [row] = await db`select id, due_at from tasks where user_id = ${A} and title = 'Cover the floor'`;
    await db`update tasks set do_on = '2026-12-25', updated_at = updated_at + 1 where id = ${row.id}`;
    const [saved] = await db`select do_on::text as do_on, due_at from tasks where id = ${row.id}`;
    expect(saved.do_on).toBe("2026-12-25");
    expect(saved.due_at).toBe(row.due_at);
  });
  test("the migration undo keeps the data, and reapply brings the columns back", async () => {
    const undo = readFileSync(join(ROOT, "insforge/undo/projects_hold.sql"), "utf8");
    const up = readFileSync(join(ROOT, "insforge/migrations/20261226110000_projects-hold.sql"), "utf8");
    expect(up).toContain("waiting_for");
    expect(up).toContain("resting_at");
    for (const sql of [up, undo]) expect(sql).not.toMatch(/\bdrop (table|column)\b|\bdelete from\b|\btruncate\b/i);
    await db`set role project_admin`;
    await db.unsafe(undo).simple();
    const [kept] = await db`select title from tasks where user_id = ${A} and title = 'Buy tape'`;
    expect(kept.title).toBe("Buy tape");
    await db.unsafe(up).simple();
    const [back] = await db`select waiting_for from tasks where user_id = ${A} and title = 'Buy tape'`;
    expect(back.waiting_for).toBeNull();
    await db`reset role`;
  });
});

test("an emergency during task breakdown gives help instead of a first step", () => {
  for (const text of LINES.emergency) {
    const html = renderToStaticMarkup(createElement(StepAnswer, { text }));
    expect(html).toContain("Help is available");
    expect(html).toContain('href="tel:101"');
    expect(html).toContain('href="tel:1201"');
    expect(html).not.toContain("Start here:");
  }
  expect(renderToStaticMarkup(createElement(StepAnswer, { text: "Open the window." }))).toContain("Start here:");
});

test("missing live storage rejects the metadata read", async () => {
  const getter = spyOn(insforge, "default").mockReturnValue(null);
  try {
    await expect(loadExtras("person", false)).rejects.toMatchObject({ code: "unavailable" });
  } finally {
    getter.mockRestore();
  }
});
