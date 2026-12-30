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
const items = ["one", "two"].map(id => ({ id, kind: "task", body: "Garden", state: "sent" }));
function launch(path: string, memory = new Map<string, string>()) {
  const window = new Field();
  const fields = new Map<string, Field>();
  const field = (name: string) => {
    if (!fields.has(name)) fields.set(name, new Field());
    return fields.get(name)!;
  };
  const calls: unknown[][] = [];
  const opened: string[] = [];
  const cards = items.map(item => ({
    querySelector: (tag: string) => ({ textContent: tag === "p" ? item.body : "Task reminder" }),
    querySelectorAll: () => [{ textContent: "Open task", click: () => opened.push(item.id) }],
  }));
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
    sessionStorage: { getItem: memory.get.bind(memory), setItem: memory.set.bind(memory),
      removeItem: memory.delete.bind(memory), clear: memory.clear.bind(memory) },
    location: { protocol: path === "capture" ? "tempo-shell:" : "https:", hostname: path,
      pathname: path, assign: (url: string) => navigation.push(url) },
    document: { readyState: "loading", getElementById: field, querySelector: field,
      addEventListener() {}, querySelectorAll: (tag: string) =>
        tag === "section" && path === "/notifications" ? cards : [] },
    fetch: async () => Response.json({items}), MutationObserver: class { observe() {} },
  });
  window.emit("DOMContentLoaded");
  return { field, ipc, calls, opened, navigation };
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
  test(`preload on ${path} notices both ids and opens the second task`, async () => {
    const memory = new Map<string, string>();
    const page = launch(path, memory);
    await settle();
    expect(page.calls.filter(args => args[0] === "tempo:notify").map(args => args[3])).toEqual(["one", "two"]);
    page.ipc.emit("tempo:open-reminder", {}, {id:"two"});
    if (path !== "/notifications") expect(page.navigation).toEqual(["/notifications"]);
    const destination = path === "/notifications" ? page : launch("/notifications", memory);
    await settle();
    expect(destination.opened).toEqual(["two"]);
    expect(memory.size).toBe(0);
  });
}
