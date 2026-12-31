import { expect, spyOn, test } from "bun:test";
import { collect, earned } from "../../apps/web/components/parts/play/Events";
import { type Book, type Command, empty, type Snapshot } from "../../apps/web/lib/parts/play/book";
import { example } from "../../apps/web/lib/parts/play/trail";
import { answer, pending, type Sheet } from "../../apps/web/lib/parts/start/model";
import { coachSkills, connectSettings, exchange, settingsFor } from "../../apps/web/lib/parts/start/ports";

const day = example.day;
const now = Date.parse(day) + 3600000;
const on: Book = { ...empty, settings: { ...empty.settings, on: true }, since: now };
const task = { ...example.tasks[0], updatedAt: now, status: "done" as const, completedAt: now };
const life = { ...example, tasks: [task] };

test("the first confirmed step counts once and undo leaves the dated word visible", () => {
  const step = { ...example.tasks[0], updatedAt: now, checklist: [{ id: "a", text: "Open", completed: true }] };
  const first = earned(on, { ...example, tasks: [step] });
  expect(first.stamps).toEqual([{ id: "step:example", day, kind: "step" }]);
  const kept = { ...first, stamps: [{ ...first.stamps[0], word: "שלום" }] };
  expect(earned(kept, { ...example, tasks: [step] })).toBe(kept);
  expect(earned(kept, example)).toBe(kept);
  const done = earned(on, life);
  expect(done.stamps).toEqual([{ id: "done:example", day, kind: "done" }]);
  expect(earned(done, { ...example, tasks: [{ ...example.tasks[0], updatedAt: now }] })).toBe(done);
});

test("rest, personal off, limits, exclusions and private topics win over new activity", () => {
  for (const book of [
    empty, { ...on, quiet: day }, { ...on, rest: day }, { ...on, since: now + 1 },
    { ...on, settings: { ...on.settings, count: [] } },
    { ...on, stamps: Array.from({ length: 5 }, (_, i) => ({ id: String(i), day, kind: "done" as const })) },
  ]) expect(earned(book, life)).toBe(book);
  expect(earned(on, { ...life, tasks: [{ ...task, description: "medicine" }] })).toBe(on);
  expect(earned({ ...on, since: 0 }, { ...life, tasks: [{ ...task, completedAt: 1 }] }).stamps).toEqual([]);
});

test("a second device and a lost acknowledgement converge on the same stamp", async () => {
  let row: Snapshot = { data: on, version: 1 };
  let reads = 0;
  const send = async (cmd: Command, owner: string) => {
    expect(owner).toBe("same");
    if (cmd.op === "read") {
      reads++;
      return row;
    }
    if (cmd.version !== row.version || cmd.op !== "save") throw Error("stale");
    row = { version: row.version + 1, data: cmd.data };
    throw Error("lost");
  };
  const read = () => collect("same", life, () => true, send);
  const result = await Promise.all([read(), read()]);
  expect(reads).toBe(4);
  expect(row.version).toBe(2);
  expect(row.data.stamps).toHaveLength(1);
  expect(result).toEqual([row.data, row.data]);
  expect(await read()).toEqual(row.data);
  expect(row.version).toBe(2);
});

test("a competing switch-off stops retry, and a help line during the read stops the save", async () => {
  const ops: string[] = [];
  let data = on;
  const send = async (cmd: Command) => {
    ops.push(cmd.op);
    if (cmd.op === "read") return { version: 1, data };
    data = empty;
    throw Error("changed");
  };
  expect(await collect("a", life, () => true, send)).toBe(empty);
  expect(ops).toEqual(["read", "save", "read"]);
  let ready = true;
  data = on;
  await collect("a", life, () => ready, cmd => { ready = false; return send(cmd); });
  expect(ops).toEqual(["read", "save", "read", "read"]);
});

test("current account choices prefill the sheet without inventing choices for a new account", () => {
  expect(settingsFor({}).existing()).toEqual({});
  expect(settingsFor({ largerType: false, friendlyLetters: true, tempoMode: "advanced",
    lessMotion: true, saveSound: false, inAppNotifications: false }).existing()).toEqual({
    look: "Bigger with easier letters", mode: "Advanced", motion: "Still and quiet", first: "No",
  });
  expect(settingsFor({ lessMotion: false, saveSound: true }).existing().motion).toBe("Like my device, sounds on");
  let opened = 0;
  const skills = coachSkills(() => { opened++; });
  skills.open("Not now");
  expect(opened).toBe(0);
  skills.open("Everyday questions");
  expect(opened).toBe(1);
});

test("a new reader gets the saved sheet at 3, 4 and 10, preserving skips and exact words", async () => {
  let sheet: Sheet = { length: "15 minutes", answers: {} };
  let revision = 0;
  const client = spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    expect(url).toBe("/api/flow/start");
    const body = JSON.parse(String(init?.body));
    if (body.op === "save") {
      expect(body.revision).toBe(revision++);
      sheet = body.sheet;
    }
    return Response.json({ revision, sheet, existing: { quiet: "20:45 – 08:00" } });
  });
  const disconnect = connectSettings("one", { tempoMode: "standard" }, () => {});
  try {
    for (let i = 1; i <= 18; i++) {
      const key = pending(sheet)[0][1];
      const next = answer(sheet, key, key === "task" ? "  שלום 🌱\n" : null);
      await exchange("one", { revision, sheet: next, day });
      if ([3, 4, 10].includes(i)) {
        const second = await exchange("one");
        expect(second.existing).toEqual({ mode: "Standard", quiet: "20:45 – 08:00" });
        expect(second.sheet?.answers.task).toBe("  שלום 🌱\n");
        expect(second.sheet?.answers.look).toBeNull();
        expect(pending(second.sheet!)[0][1]).toBe(i === 3 ? "mode" : i === 4 ? "motion" : "hard");
      }
    }
    expect(pending(sheet)).toHaveLength(0);
    expect((await exchange("two")).existing?.mode).toBeUndefined();
    disconnect();
    expect((await exchange("one")).existing?.mode).toBeUndefined();
  } finally {
    disconnect();
    client.mockRestore();
  }
});

test("only an exact Start switch greets, with no email or account fallback", () => {
  for (const start of ["1", "true", "0"]) {
    const result = Bun.spawnSync([process.execPath, "-e", `
      import { createElement as h } from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { Today } from "./components/flow/Today";
      import { Context } from "./components/flow/ui";
      import { routes } from "./components/flow/routes";
      import { calendar } from "./lib/insforge/flow/dates";
      const uid = "account-123";
      const rows = Object.fromEntries(routes.today.read.map(k => [k, []]));
      const view = { uid, rows, mock: true, day: "2027-01-02", cal: calendar("UTC"), screen: "today",
        prefs: {locale:"en"}, device:{}, client:{} };
      const render = name => renderToStaticMarkup(h(Context.Provider, {value:{...view,
        account:{profile:{name}, user:{id:uid,email:"person@example.invalid"}}}}, h(Today)));
      const pages = ["דנה", null, uid, "person@example.invalid", "10000000-0000-4000-a000-000000000000"].map(render);
      console.log(JSON.stringify({pages, loaded:Object.keys(require.cache).filter(p=>/\\/parts\\/(start|play)\\//.test(p))}));
    `], { cwd: import.meta.dir + "/../../apps/web", env: {
      NEXT_PUBLIC_TEMPO_PART_START: start, NEXT_PUBLIC_TEMPO_PART_PLAY: "true",
    } });
    if (!result.success) throw Error(result.stderr.toString());
    const { pages, loaded } = JSON.parse(result.stdout.toString());
    expect(loaded).toEqual([]);
    expect(pages[0].includes("Hello, <bdi>דנה</bdi>.")).toBe(start === "1");
    for (const html of pages.slice(1)) {
      expect(html.includes("Hello.")).toBe(start === "1");
      expect(html).not.toMatch(/account-123|person@example|10000000-0000/);
    }
  }
}, 15000);
