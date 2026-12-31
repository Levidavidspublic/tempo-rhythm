import { Transpiler } from "bun";
import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../core/preload.ts", import.meta.url), "utf8");
const code = new Transpiler({ loader: "ts" }).transformSync(source.replace(
  'import { contextBridge, ipcRenderer } from "electron";', ""
));
const settle = () => new Promise(resolve => setImmediate(resolve));

class Field extends EventEmitter {
  value = "";
  isConnected = true;
  disabled = true;
  hidden = false;
  addEventListener = this.on;
  focus() {}
}
const items = ["one", "two"].map(id => ({
  id, targetId: id === "one" ? "4900b754-275a-44f7-b3e4-4a6fef3aee90" : "bc6def84-e186-4274-a098-c20228180c61", kind: "task", body: "Garden", state: "sent"
}));
function launch(path: string, memory = new Map<string, string>(), inbox = items, tasks = items, delay = Promise.resolve(), folded = false) {
  let requests = 0;
  const location = { protocol: path === "capture" ? "tempo-shell:" : "https:", hostname: path,
    pathname: path, replace: (url: string) => navigation.push(url), assign: (url: string) => navigation.push(url) };
  let veto = false;
  const window = Object.assign(new Field(), {
    dispatchEvent: () => !veto,
  });
  const timers: (() => void)[] = [];
  const fields = new Map<string, Field>();
  const field = (name: string) => {
    if (!fields.has(name)) fields.set(name, new Field());
    return fields.get(name)!;
  };
  const calls: unknown[][] = [];
  const opened: string[] = [];
  const cards = inbox.slice(0, 1).map(item => ({
    querySelector: (tag: string) => ({ textContent: tag === "p" ? item.body : "Task reminder" }),
    querySelectorAll: () => [{ textContent: "Open task", click: () => opened.push(item.id) }],
  }));
  const rows = tasks.map(item => ({
    dataset: {task: item.targetId},
    querySelector: (selector: string) => selector === "button" ? {
      textContent: "Done", click: () => opened.push(`ticked ${item.id}`),
    } : null,
  }));
  let changed = () => {};
  let timeout = () => {};
  const ipc = Object.assign(new EventEmitter(), {
    async invoke(...args: unknown[]) {
      calls.push(args);
      if (args[1] === "read") return {version: 1, text: "", locked: false};
      return true;
    },
  });
  const navigation: string[] = [];
  runInNewContext(code, {
    process: { isMainFrame: true, argv: [] }, contextBridge: { exposeInMainWorld() {} },
    ipcRenderer: ipc, window, AbortSignal, Event, queueMicrotask, setInterval(fn: () => void) { timers.push(fn); },
    setTimeout(fn: () => void) { timeout = fn; }, clearTimeout() { timeout = () => {}; },
    sessionStorage: { getItem: memory.get.bind(memory), setItem: memory.set.bind(memory),
      removeItem: memory.delete.bind(memory), clear: memory.clear.bind(memory) },
    location,
    document: { readyState: "loading", getElementById: field, querySelector: field,
      addEventListener() {}, querySelectorAll: (tag: string) => {
        if (folded && tag === "button") return [{ textContent: "A reminder is waiting" }];
        if (tag === "section" && path === "/notifications") return cards;
        if (tag === ".row[data-task]" && ["/tasks", "/projects"].includes(location.pathname)) return rows;
        if (tag.includes("textarea")) return [...fields.values()].filter(f => f.isConnected);
        return [];
      } },
    fetch: async () => { requests++; await delay; return Response.json({items: inbox}); },
    MutationObserver: class {
      constructor(fn: (records: MutationRecord[]) => void) { changed = () => fn([]); }
      observe() {}
      disconnect() { changed = () => {}; }
    },
  });
  window.emit("DOMContentLoaded");
  return { window, tick: () => timers.forEach(fn => { fn(); }), guard: (value: boolean) => { veto = value; },
    field, ipc, calls, opened, navigation, rows, location, requests: () => requests, changed: () => changed(), expire: () => timeout() };
}

test("sign-in clears a live editor and a late reply cannot bring back its text", async () => {
  const { field, ipc, calls } = launch("capture");
  await settle();
  const note = field("text");
  note.value = "before sign-in";
  note.emit("input");
  expect(field("send").disabled).toBe(false);
  ipc.emit("tempo:state", {}, { version: 2, text: "", offer: "held", locked: false });
  ipc.emit("tempo:state", {}, { version: 1, text: "before sign-in", locked: false });
  await settle();
  expect(note.value).toBe("");
  expect(field("send").disabled).toBe(true);
  expect(field("claim").hidden).toBe(false);
  expect(calls.at(-1)).toEqual(["tempo:edit", "before sign-in", 1]);
  note.value = "second person";
  note.emit("input");
  ipc.emit("tempo:state", {}, { version: 3, text: "", locked: false });
  expect(note.value).toBe("");
  expect(field("send").disabled).toBe(true);
});

for (const path of ["/tasks", "/today", "/pages", "/notifications"]) {
  for (const identical of [true, false]) {
    for (const selected of items) {
      test(`preload on ${path} identifies task ${selected.id} with ${identical ? "identical" : "different"} words`, async () => {
        // Inbox order is newest first. Only the newest card is visible.
        const inbox = items.map(item => ({...item, body: identical ? "Garden" : item.id}));
        const memory = new Map<string, string>();
        const page = launch(path, memory, inbox);
        await settle();
        const notices = page.calls.filter(args => args[0] === "tempo:notify");
        expect(notices.map(args => args[3])).toEqual(["one", "two"]);
        expect(notices.map(args => [args[1], args[4]])).toEqual([
          ["Task reminder", "Open task"], ["Task reminder", "Open task"],
        ]);
        const notice = notices.find(args => args[3] === selected.id)!;
        expect(notice[2]).toBe(inbox.find(item => item.id === selected.id)!.body);
        expect(notice[5]).toBe(selected.targetId);
        page.ipc.emit("tempo:open-reminder", {}, {id: selected.id});
        await settle();
        expect(memory.size).toBe(0);
        page.changed();
        page.expire();
        expect(page.opened).toEqual([]);
        expect(page.navigation).toEqual([]);
        expect(page.requests()).toBe(1);
      });
    }
  }
}

test("a new account or a dropped task leaves Tasks alone without a fallback jump", async () => {
  for (const inbox of [items.slice(0, 1), items]) {
    const memory = new Map<string, string>();
    const page = launch("/pages", memory);
    await settle();
    page.ipc.emit("tempo:open-reminder", {}, {id: "two"});
    const destination = launch("/tasks", memory, inbox, inbox === items ? items.slice(0, 1) : items);
    await settle();
    destination.expire();
    expect(destination.navigation).toEqual([]);
    expect(destination.opened).toEqual([]);
    expect(memory.size).toBe(0);
  }
});

test("a slow inbox reply after opening a project never presses Done", async () => {
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  const memory = new Map<string, string>();
  const page = launch("/pages", memory);
  await settle();
  page.ipc.emit("tempo:open-reminder", {}, {id: "two"});
  const destination = launch("/tasks", memory, items, items, slow);
  await settle();
  destination.location.pathname = "/projects";
  release();
  await settle();
  destination.changed();
  expect(destination.opened).toEqual([]);
  expect(destination.navigation).toEqual([]);
});

test("no delayed jump after typing a new memory, even when task rows arrive late", async () => {
  const memory = new Map<string, string>();
  const source = launch("/today", memory);
  await settle();
  source.ipc.emit("tempo:open-reminder", {}, {id: "two"});
  const page = launch("/tasks", memory, items, []);
  await settle();
  page.location.pathname = "/settings";
  page.field("memory").value = "new words";
  page.expire();
  const other = launch("/tasks");
  page.rows.push(...other.rows);
  page.changed();
  page.changed();
  expect(other.opened).toEqual([]);
  expect(page.opened).toEqual([]);
  expect(page.navigation).toEqual([]);
  expect(page.field("memory").value).toBe("new words");
});

for (const path of ["/tasks", "/coach", "/journal"]) {
  test(`${path} tracks unsaved words, clearing and a completed save`, async () => {
    const page = launch(path);
    const field = page.field("editor");
    const mark = () => page.calls.filter(([name]) => name === "tempo:dirty").at(-1);
    const type = (value: string) => {
      page.window.emit("beforeinput", { isTrusted: true, target: field });
      field.value = value;
      page.window.emit("input", { isTrusted: true, target: field });
    };
    type("first");
    expect(mark()).toEqual(["tempo:dirty", true]);
    type("");
    expect(mark()).toEqual(["tempo:dirty", false]);
    type("second");
    page.window.emit("submit", {});
    page.guard(path === "/journal");
    page.tick();
    await settle();
    expect(mark()).toEqual(["tempo:dirty", true]);
    // Quick add and Coach clear programmatically. Journal keeps the saved
    // text and releases its beforeunload guard.
    if (path === "/journal") page.guard(false);
    else field.value = "";
    page.tick();
    await settle();
    expect(mark()).toEqual(["tempo:dirty", false]);
    type("next edit");
    expect(mark()).toEqual(["tempo:dirty", true]);
  });
}

test("clearing one field cannot clear a different or detached edit", () => {
  const page = launch("/journal");
  for (const name of ["first", "second"]) {
    const target = page.field(name);
    target.value = name;
    page.window.emit("input", { isTrusted: true, target });
  }
  page.field("first").isConnected = false;
  page.field("first").value = "";
  page.field("second").value = "";
  page.tick();
  expect(page.calls.filter(([name]) => name === "tempo:dirty").at(-1)).toEqual(["tempo:dirty", true]);
});

test("Journal still asking to stay takes priority over an empty editor", () => {
  const page = launch("/journal");
  const field = page.field("body");
  page.guard(true);
  field.value = "pending";
  page.window.emit("input", { isTrusted: true, target: field });
  page.tick();
  field.value = "";
  page.tick();
  expect(page.calls.filter(([name]) => name === "tempo:dirty").at(-1)).toEqual(["tempo:dirty", true]);
  page.guard(false);
  page.tick();
  expect(page.calls.filter(([name]) => name === "tempo:dirty").at(-1)).toEqual(["tempo:dirty", false]);
});

const reports = (page: ReturnType<typeof launch>) => page.calls.filter(([name]) => name === "tempo:dirty");

test("a saved Journal releases its replaced fields on the next screen", () => {
  const page = launch("/journal");
  page.guard(true);
  const target = page.field("entry");
  target.value = "write";
  page.window.emit("input", { isTrusted: true, target });
  target.isConnected = false;
  page.location.pathname = "/today";
  page.tick();
  expect(reports(page).at(-1)).toEqual(["tempo:dirty", true]);
  page.guard(false);
  page.tick();
  expect(reports(page).at(-1)).toEqual(["tempo:dirty", false]);
});

test("an emptied saved title and a guard restored on another screen still ask", () => {
  const page = launch("/tasks");
  const target = page.field("title");
  target.value = "existing";
  page.window.emit("beforeinput", { isTrusted: true, target });
  target.value = "";
  page.window.emit("input", { isTrusted: true, target });
  page.guard(true);
  page.tick();
  expect(reports(page).at(-1)).toEqual(["tempo:dirty", true]);
  page.guard(false);
  page.tick();
  expect(reports(page).at(-1)).toEqual(["tempo:dirty", false]);
  page.location.pathname = "/today";
  page.guard(true);
  page.tick();
  expect(reports(page).at(-1)).toEqual(["tempo:dirty", true]);
});

for (const route of ["/coach", "/tasks", "/journal"]) {
  test(`${route} detects restored and dictated words without sending them`, () => {
    const page = launch(route);
    const target = page.field("editor");
    target.value = "restored words";
    page.tick();
    expect(reports(page).at(-1)).toEqual(["tempo:dirty", true]);
    target.value = "";
    page.window.emit("input", { isTrusted: true, target });
    expect(reports(page).at(-1)).toEqual(["tempo:dirty", false]);
    target.value = "dictated words";
    page.tick();
    expect(reports(page).at(-1)).toEqual(["tempo:dirty", true]);
    page.ipc.emit("tempo:check");
    expect(page.calls.at(-1)).toEqual(["tempo:checked", true]);
    expect(JSON.stringify(page.calls)).not.toContain("words");
  });
}

test("a late Journal save does not acknowledge replacement dictation", () => {
  const page = launch("/journal");
  const field = page.field("editor");
  field.value = "first";
  page.guard(true);
  page.tick();
  field.value = "new dictation";
  page.guard(false);
  page.tick();
  expect(reports(page).at(-1)).toEqual(["tempo:dirty", true]);
});

test("Quit retries only the current local edit without submitting it", async () => {
  const { field, ipc, calls } = launch("capture");
  await settle();
  const note = field("text");
  note.value = "unfinished";
  note.emit("input");
  const before = calls.length;
  ipc.emit("tempo:save-draft");
  expect(note.value).toBe("unfinished");
  ipc.emit("tempo:state", {}, { version: 2, text: "", locked: false });
  ipc.emit("tempo:save-draft");
  await settle();
  expect(calls.slice(before)).toEqual([["tempo:edit", "unfinished", 1]]);
});

test("folded inbox forwards each reminder's own scheduled time, even in the same minute", async () => {
  const dueAt = Date.now() - 120000;
  const inbox = items.map(item => ({ ...item, dueAt }));
  const page = launch("/today", new Map(), inbox, items, Promise.resolve(), true);
  await settle();
  inbox[0]!.dueAt += 60000;
  page.tick();
  await settle();
  expect(page.calls.filter(call => call[0] === "tempo:notify").map(call => [call[2], call[3], call[6]])).toEqual([
    ["A reminder is waiting", "one", dueAt], ["A reminder is waiting", "two", dueAt],
    ["A reminder is waiting", "one", dueAt + 60000], ["A reminder is waiting", "two", dueAt],
  ]);
});

test("a failed local edit can be retried after going offline only with its original version", async () => {
  const { field, ipc, calls } = launch("capture");
  await settle();
  const invoke = ipc.invoke.bind(ipc);
  Object.assign(ipc, { async invoke(...args: unknown[]) {
    await invoke(...args);
    return "Could not save. Keep this window open.";
  } });
  const note = field("text");
  note.value = "old editor";
  note.emit("input");
  await settle();
  ipc.emit("tempo:state", {}, { version: 2, text: "", locked: false });
  const before = calls.length;
  ipc.emit("tempo:save-draft");
  await settle();
  expect(note.value).toBe("");
  expect(calls.slice(before)).toEqual([["tempo:edit", "old editor", 1]]);
});

test("one attempt per inbox look for duplicate waiting rows and no words in the waiting list", async () => {
  const row = { ...items[0]!, dueAt: 100 };
  const inbox = [row, row, { ...row, state: "opened" }];
  const page = launch("/today", new Map(), inbox);
  await settle();
  expect(page.calls.filter(call => call[0] === "tempo:notify")).toHaveLength(1);
  expect(page.calls.find(call => call[0] === "tempo:waiting")?.[1]).toEqual([["one", 100]]);
  inbox.length = 0;
  page.tick();
  await settle();
  expect(page.calls.filter(call => call[0] === "tempo:waiting").at(-1)?.[1]).toEqual([]);
});

test("one inbox look offers at most twenty new notices", async () => {
  const inbox = Array.from({ length: 25 }, (_, i) => ({ ...items[0]!, id: String(i) }));
  const page = launch("/today", new Map(), inbox);
  await settle();
  expect(page.calls.filter(call => call[0] === "tempo:notify").map(call => call[3]))
    .toEqual(inbox.slice(0, 20).map(item => item.id));
});
