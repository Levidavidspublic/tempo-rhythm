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
  disabled = true;
  hidden = false;
  addEventListener = this.on;
  focus() {}
}
const items = ["one", "two"].map(id => ({
  id, targetId: `task-${id}`, kind: "task", body: "Garden", state: "sent"
}));
function launch(path: string, memory = new Map<string, string>(), inbox = items, tasks = items) {
  const window = new Field();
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
      textContent: "Renamed task", click: () => opened.push(item.id),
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
    ipcRenderer: ipc, window, AbortSignal, setInterval() {},
    setTimeout(fn: () => void) { timeout = fn; }, clearTimeout() { timeout = () => {}; },
    sessionStorage: { getItem: memory.get.bind(memory), setItem: memory.set.bind(memory),
      removeItem: memory.delete.bind(memory), clear: memory.clear.bind(memory) },
    location: { protocol: path === "capture" ? "tempo-shell:" : "https:", hostname: path,
      pathname: path, replace: (url: string) => navigation.push(url), assign: (url: string) => navigation.push(url) },
    document: { readyState: "loading", getElementById: field, querySelector: field,
      addEventListener() {}, querySelectorAll: (tag: string) => {
        if (tag === "section" && path === "/notifications") return cards;
        if (tag === ".row[data-task]" && path === "/tasks") return rows;
        return [];
      } },
    fetch: async () => Response.json({items: inbox}),
    MutationObserver: class {
      constructor(fn: () => void) { changed = fn; }
      observe() {}
      disconnect() { changed = () => {}; }
    },
  });
  window.emit("DOMContentLoaded");
  return { field, ipc, calls, opened, navigation, rows, changed: () => changed(), expire: () => timeout() };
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
      test(`preload on ${path} opens ${selected.id} with ${identical ? "identical" : "different"} words`, async () => {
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
        page.ipc.emit("tempo:open-reminder", {}, {id: selected.id});
        await settle();
        const destination = page.navigation.length ? launch(page.navigation[0]!, memory, inbox) : page;
        await settle();
        expect(destination.opened).toEqual([selected.id]);
        expect(page.navigation).toEqual(["/tasks"]);
        expect(memory.size).toBe(0);
        destination.changed();
        destination.expire();
        expect(destination.opened).toEqual([selected.id]);
        expect(destination.navigation).toEqual([]);
      });
    }
  }
}

test("a new account or a dropped task returns silently to Today", async () => {
  for (const inbox of [items.slice(0, 1), items]) {
    const memory = new Map<string, string>();
    const page = launch("/pages", memory);
    await settle();
    page.ipc.emit("tempo:open-reminder", {}, {id: "two"});
    const destination = launch("/tasks", memory, inbox, inbox === items ? items.slice(0, 1) : items);
    await settle();
    destination.expire();
    expect(destination.navigation).toEqual(["/today"]);
    expect(destination.opened).toEqual([]);
    expect(memory.size).toBe(0);
  }
});

test("wait for the task row and open only once", async () => {
  const memory = new Map([["tempo.pendingReminder", "two"]]);
  const page = launch("/tasks", memory, items, []);
  await settle();
  expect(page.opened).toEqual([]);
  const other = launch("/tasks");
  page.rows.push(...other.rows);
  page.changed();
  page.changed();
  page.expire();
  expect(other.opened).toEqual(["two"]);
  expect(page.navigation).toEqual([]);
});
