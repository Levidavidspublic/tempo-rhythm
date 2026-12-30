import { contextBridge, ipcRenderer } from "electron";

type Reminder = { id: string; targetId?: string; body: string; kind: "task" | "start"; state: string };

function dueReminders(items: Reminder[]) {
  return items.filter(row => row && typeof row.id === "string" && row.id &&
    typeof row.body === "string" && row.state === "sent" && (row.kind === "task" || row.kind === "start"));
}

function arg(name: string): string {
  const prefix = `--${name}=`;
  const hit = process.argv.find((item) => item.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : "";
}

contextBridge.exposeInMainWorld("tempoShell", {
  version: arg("tempo-version"),
  platform: arg("tempo-platform"),
  notify(title: string, body: string) {
    return ipcRenderer.invoke("tempo:notify", title, body);
  },
  setBadge(count: number) {
    return ipcRenderer.invoke("tempo:setBadge", count);
  },
});

// These controls live only in isolated preload. Nothing is added to the page bridge.
if (process.isMainFrame && location.protocol === "tempo-shell:") {
  window.addEventListener("DOMContentLoaded", () => {
    const form = document.querySelector("form");
    const field = (id: string) => document.getElementById(id) as HTMLInputElement;
    let version = -1;
    let offer = "";
    const invoke = (action: string, value = "") => ipcRenderer.invoke("tempo:local", action, value, version);
    document.getElementById("hosted")?.addEventListener("click", () => void invoke("hosted"));
    document.getElementById("cancel")?.addEventListener("click", () => void invoke("cancel"));
    document.getElementById("off")?.addEventListener("click", () => void invoke("shortcut", ""));
    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (location.hostname === "start") void invoke("choose", field("address").value);
      if (location.hostname === "shortcut") void invoke("shortcut", field("keys").value);
    });
    if (location.hostname !== "capture") return;
    const note = field("text"),
      send = field("send"),
      status = field("status");
    // A receipt for an earlier capture may arrive during the next keystroke.
    // Keep active edits in the editor until the user queues this particular note.
    let editing = false;
    function persist() {
      const text = note.value;
      const current = version;
      void ipcRenderer.invoke("tempo:edit", text, current).then((result) => {
        if (current === version && editing && !note.disabled && note.value === text) status.textContent = result;
      });
    }
    function update(state: {
      version: number;
      offer?: string;
      message: string;
      text?: string;
      locked: boolean;
      canStart?: boolean;
      privateView?: boolean;
    }) {
      if (state.version < version) return;
      if (state.version !== version) {
        version = state.version;
        editing = false;
        note.value = "";
        note.disabled = send.disabled = true;
      }
      offer = state.offer ?? "";
      field("claim").hidden = !offer;
      status.textContent = state.message;
      field("another").hidden = !state.canStart;
      note.hidden = !!state.privateView;
      if (!editing && state.text !== undefined && note.value !== state.text)
        note.value = state.text;
      note.disabled = state.locked;
      send.disabled = state.locked || !note.value.trim();
      if (!state.locked) note.focus();
    }
    for (const action of ["yes", "decline"]) {
      field(action).addEventListener("click", () => {
        if (offer) void invoke(action, offer).then(update);
      });
    }
    field("another").addEventListener("click", () => void invoke("another").then(update));
    ipcRenderer.on("tempo:state", (_, state) => update(state));
    void invoke("read").then(update);
    note.addEventListener("input", () => {
      editing = true;
      send.disabled = note.disabled || !note.value.trim();
      persist();
    });
    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (send.disabled) return;
      send.disabled = note.disabled = true;
      void invoke("send", note.value).then((state) => {
        if (state.version < version) return;
        if (state.canStart) editing = false;
        update(state);
      });
    });
  });
} else if (process.isMainFrame) {
  // Keep only field references in this document. A submit or a request
  // completing does not mean that the user's current edit was saved.
  const edits = new Set<HTMLElement>();
  let dirty = false;
  let guarded: HTMLElement | undefined;
  function report() {
    const pending = edits.size > 0;
    if (dirty === pending) return;
    dirty = pending;
    void ipcRenderer.invoke("tempo:dirty", dirty);
  }
  function checkEdits() {
    if (!edits.size) return;
    // Journal can keep the saved text. Only trust a guard we saw for
    // this edit being released, never the mere absence of a guard.
    if (location.pathname === "/journal") {
      const blocked = !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
      if (blocked) {
        if (edits.size === 1) guarded = edits.values().next().value;
        return;
      }
      if (guarded?.isConnected) edits.delete(guarded);
      guarded = undefined;
    }
    for (const field of edits) {
      if (!field.isConnected) continue;
      if (("value" in field && field.value === "") ||
          (field.isContentEditable && field.textContent === "")) edits.delete(field);
    }
    if (!edits.size) guarded = undefined;
    report();
  }
  window.addEventListener("input", (event) => {
    if (!event.isTrusted || !event.target) return;
    guarded = undefined;
    edits.add(event.target as HTMLElement);
    report();
    checkEdits();
  }, true);
  // Controlled fields can be cleared without an input event.
  window.addEventListener("blur", checkEdits, true);
  window.addEventListener("submit", () => queueMicrotask(checkEdits), true);
  setInterval(checkEdits, 250);
  ipcRenderer.on("tempo:signed-out", () => {
    sessionStorage.clear();
    edits.clear();
    guarded = undefined;
    report();
  });
  let banner: HTMLElement | undefined;
  ipcRenderer.on("tempo:connection", (_, offline: boolean) => {
    if (!offline) {
      banner?.remove();
      banner = undefined;
      return;
    }
    if (banner || !document.body) return;
    banner = document.createElement("div");
    banner.setAttribute("role", "status");
    banner.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483647;padding:1rem";
    banner.textContent = "No connection right now. Tempo will try again automatically.";
    document.body.append(banner);
  });
  let active = false;
  let generation = 0;
  ipcRenderer.on("tempo:clear-reminders", () => { generation++; });
  const lookReminders = async () => {
    if (active) return;
    active = true;
    const start = generation;
    try {
      const away = await ipcRenderer.invoke("tempo:window-away");
      if (!away || generation !== start) return;
      const response = await fetch("/api/flow/reach", {
        method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Tempo-Session": "1" },
        body: JSON.stringify({ op: "inbox" }), signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) return;
      const data = await response.json();
      if (generation !== start || !Array.isArray(data?.items)) return;
      const folded = Array.from(document.querySelectorAll("button")).some(button =>
        button.textContent?.trim() === "A reminder is waiting");
      for (const item of dueReminders(data.items)) {
        if (generation !== start) return;
        const title = item.kind === "task" ? "Task reminder" : "Tempo Flow";
        const action = item.kind === "task" ? "Open task" : "Do now";
        await ipcRenderer.invoke("tempo:notify", title, folded ? "A reminder is waiting" : item.body, item.id, action, item.targetId);
      }
    } catch {
      // Retry on the next regular inbox check.
    } finally {
      active = false;
    }
  };
  const startReminders = () => {
    void lookReminders();
    setInterval(() => void lookReminders(), 15000);
    document.addEventListener("visibilitychange", () => void lookReminders());
    window.addEventListener("blur", () => void lookReminders());
    ipcRenderer.on("tempo:window-away", () => void lookReminders());
  };
  if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", startReminders);
  else startReminders();
}
