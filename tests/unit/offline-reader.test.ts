import { expect, test } from "bun:test";

test("the offline reader hides a failed write and retries with the first session mark", async () => {
  for (const first of ["", "first"]) for (const signedOut of [false, true]) {
    const tab = await offlineTab("?", "write", first);
    const { state } = tab;
    const retry = tab.pendingRetry();
    expect(state.section.hidden).toBe(true);
    expect(state.draft.value).toBe("");
    expect(state.raw).toContain("Quiet words");
    expect(retry).toBeDefined();
    if (signedOut) {
      tab.leave("signed-out");
      expect(state.section.hidden).toBe(true);
      expect(state.draft.value).toBe("");
    }
    // Even a callback queued before sign-out must respect the first mark.
    state.blocked = "";
    retry();
    expect(state.section.hidden).toBe(signedOut);
    expect(state.draft.value).toBe(signedOut ? "" : "Quiet words");
    expect(signedOut ? state.raw : JSON.parse(state.raw).session).toBe(signedOut ? "" : first);
  }
});

const tabKey = "tempo:flow:tab:v1";
const signOutKey = "tempo:flow:sign-out:fern";

// One offline document. The other tab can change its sign-out note while this
// one cannot read storage, cannot write it, or is in the back-forward cache.
async function offlineTab(session: string, blocked = "", first = "first") {
  const worker = await Bun.file(new URL("../../apps/web/public/sw.js", import.meta.url)).text();
  const html = await new Function("self", worker + ";return offlineReader()")({ addEventListener() {} }).text();
  const section = { hidden: false };
  const draft = { value: "" };
  const pointer = { owner: "fern", path: "/", scope: "page" };
  const state = {
    note: first, blocked, draft, section,
    raw: JSON.stringify({ owner: pointer.owner, savedAt: Date.now(), session,
      data: JSON.stringify({ pages: [["page", { body: "Quiet words" }]] }) }),
  };
  const listeners = new Map<string, (event: object) => void>();
  const fire = (type: string, event = {}) => listeners.get(type)?.(event);
  const timers = new Map<number, () => void>();
  let id = 0;
  const sessionStorage = {
    getItem(key: string) {
      if (state.blocked.includes("read") || (state.blocked === "pointer" && key !== tabKey)) throw Error("unavailable");
      return key === tabKey ? state.raw : JSON.stringify(pointer);
    },
    setItem(key: string, value: string) {
      if (state.blocked.includes("write")) throw Error("full");
      if (key === tabKey) state.raw = value;
    },
    removeItem(key: string) {
      if (state.blocked.includes("remove")) throw Error("busy");
      if (key === tabKey) state.raw = "";
    },
  };
  const env = {
    document: { getElementById: (id: string) => id === "draft" ? draft : {}, querySelector: () => section },
    location: { pathname: "/" }, sessionStorage,
    window: { sessionStorage, BroadcastChannel: class {
      set onmessage(handler: (event: object) => void) { listeners.set("message", handler); }
      close() { listeners.delete("message"); }
    }, localStorage: { [signOutKey]: state.note, getItem() {
      if (state.blocked === "note") throw Error("busy");
      return state.note;
    } } },
    addEventListener(type: string, fn: (event: object) => void) { listeners.set(type, fn); },
    setTimeout(fn: () => void, ms: number) { if (ms === 1000) timers.set(++id, fn); return id; },
    clearTimeout(timer: number) { timers.delete(timer); },
  };
  new Function(...Object.keys(env), html.split("<script>")[1].split("</script>")[0])(...Object.values(env));
  return {
    state, fire,
    leave(mark: string) {
      const oldValue = state.note;
      state.note = mark;
      fire("storage", { key: signOutKey, oldValue, newValue: mark });
    },
    pendingRetry() {
      expect(timers.size).toBe(1);
      return [...timers.values()][0];
    },
    gone() {
      expect(section.hidden).toBe(true);
      expect(draft.value).toBe("");
      expect(state.raw).toBe("");
    },
  };
}

for (const blocked of ["read", "note", "pointer"]) {
  test("offline sign-out before the first successful " + blocked + " check", async () => {
    const tab = await offlineTab("?", blocked);
    tab.leave("second");
    expect(tab.state.draft.value).toBe("");
    if (tab.state.raw) {
      tab.state.blocked = "";
      tab.pendingRetry()();
    }
    tab.gone();
  });
}

test("offline sign-out can remove the draft while writes still fail", async () => {
  const tab = await offlineTab("?", "write");
  tab.leave("second");
  tab.gone();
});

test("a second sign-out during a pending removal cannot revive the draft", async () => {
  const tab = await offlineTab("?", "write remove");
  tab.leave("second");
  tab.leave("third");
  tab.state.blocked = "write";
  tab.fire("focus");
  tab.gone();
});

test("a cached page hides its text before leaving and checks the mark on return", async () => {
  const tab = await offlineTab("first");
  expect(tab.state.draft.value).toBe("Quiet words");
  tab.fire("pagehide", { persisted: true });
  expect(tab.state.draft.value).toBe("");
  tab.fire("pageshow", { persisted: true });
  expect(tab.state.draft.value).toBe("Quiet words");
  tab.fire("pagehide", { persisted: true });
  tab.state.note = "second";
  tab.fire("pageshow", { persisted: true });
  tab.gone();
});

test("focus catches a sign-out missed while the offline tab slept", async () => {
  const tab = await offlineTab("first");
  tab.state.note = "second";
  tab.fire("focus");
  tab.gone();
});

test("the other tab can announce sign-out even when its note cannot be stored", async () => {
  const tab = await offlineTab("first");
  tab.fire("message", { data: { id: "another", mark: "other" } });
  expect(tab.state.draft.value).toBe("Quiet words");
  tab.fire("message", { data: { id: "fern", mark: "second" } });
  tab.gone();
});

test("a cached reader forgets an old departure when a later session has its own draft", async () => {
  const tab = await offlineTab("first");
  const original = JSON.parse(tab.state.raw);
  tab.leave("second");
  tab.gone();
  tab.fire("pagehide", { persisted: true });
  tab.state.note = "third";
  tab.state.raw = JSON.stringify({ ...original, session: "third", data: JSON.stringify({ pages: [["page", { body: "New words" }]] }) });
  tab.fire("pageshow", { persisted: true });
  expect(tab.state.draft.value).toBe("New words");
});

test("returning from memory while a write is pending still uses the first mark", async () => {
  const tab = await offlineTab("?", "write");
  tab.fire("pagehide", { persisted: true });
  tab.state.note = "second";
  tab.fire("pageshow", { persisted: true });
  tab.gone();
});

test("a delayed removal leaves a replacement from the next session alone", async () => {
  const tab = await offlineTab("first", "remove");
  tab.leave("second");
  tab.fire("pagehide", { persisted: true });
  tab.state.note = "third";
  tab.state.blocked = "";
  tab.state.raw = JSON.stringify({ ...JSON.parse(tab.state.raw), session: "third",
    data: JSON.stringify({ pages: [["page", { body: "New words" }]] }) });
  tab.fire("pageshow", { persisted: true });
  expect(tab.state.draft.value).toBe("New words");
});

test("returning from memory after an unreadable tab checks the earlier sign-out note", async () => {
  for (const left of [false, true]) {
    const tab = await offlineTab("?", "read");
    tab.fire("pagehide", { persisted: true });
    if (left) tab.state.note = "second";
    tab.state.blocked = "";
    tab.fire("pageshow", { persisted: true });
    if (left) tab.gone();
    else expect(tab.state.draft.value).toBe("Quiet words");
  }
});
