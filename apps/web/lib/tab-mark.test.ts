import { expect, test } from "bun:test";
import { adoptTab, opensHere, recordsWait } from "./tab-state";
import { clearTaskDraft, TASK_DRAFT_KEY } from "./task-draft-session";

test("an unreadable mark freezes existing drafts until the next successful read", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  let blocked = false;
  const data = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  const localStorage = { getItem() { if (blocked) throw Error(); return "session"; } };
  Object.defineProperty(globalThis, "window", { value: { sessionStorage, localStorage }, configurable: true });
  try {
    adoptTab("person");
    data.set(TASK_DRAFT_KEY, JSON.stringify({ scope: "view" }));
    blocked = true;
    opensHere("person session");
    expect(recordsWait()).toBe(true);
    blocked = false;
    adoptTab("person");
    expect(recordsWait()).toBe(false);
    blocked = true;
    adoptTab("person");
    expect(recordsWait()).toBe(true);
    expect(clearTaskDraft(sessionStorage, "view")).toBe(false);
    expect(data.has(TASK_DRAFT_KEY)).toBe(true);
  } finally {
    blocked = false;
    adoptTab("person");
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
