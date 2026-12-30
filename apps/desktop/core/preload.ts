import { contextBridge, ipcRenderer } from "electron";

type Reminder = { id: string; targetId?: string; body: string; kind: "task" | "start"; state: string };

function dueReminders(items: Reminder[]) {
  return items.filter(row => row && typeof row.id === "string" && row.id &&
    typeof row.body === "string" && row.state === "sent" && (row.kind === "task" || row.kind === "start"));
}

// Use the task row's details button. The reminder card may represent a different task.
function openReminder(targetId: string) {
  const row = Array.from(document.querySelectorAll<HTMLElement>(".row[data-task]"))
    .find(item => item.dataset.task === targetId);
  const button = row?.querySelector("button");
  if (!button || button.disabled) return false;
  button.click();
  return true;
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
  ipcRenderer.on("tempo:signed-out", () => {
    sessionStorage.clear();
  });
  let dirty = false;
  window.addEventListener(
    "input",
    (event) => {
      if (event.isTrusted && !dirty) {
        dirty = true;
        void ipcRenderer.invoke("tempo:dirty");
      }
    },
    true
  );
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
  // Only the id crosses a full navigation. Resolve it against the current inbox.
  const pendingKey = "tempo.pendingReminder";
  let pending = location.pathname === "/tasks" ? sessionStorage.getItem(pendingKey) : null;
  sessionStorage.removeItem(pendingKey);
  let active = false;
  let generation = 0;
  let observer: MutationObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function finish() {
    pending = null;
    observer?.disconnect();
    clearTimeout(timer);
  }
  function unavailable() {
    if (!pending) return;
    finish();
    location.replace("/today");
  }
  function resolveNotice(items: Reminder[]) {
    const target = items.find(row => row?.id === pending && row.kind === "task")?.targetId;
    if (typeof target !== "string" || !target) return unavailable();
    const tryOpen = () => {
      if (pending && openReminder(target)) finish();
    };
    observer = new MutationObserver(tryOpen);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    timer = setTimeout(unavailable, 10000);
    tryOpen();
  }
  ipcRenderer.on("tempo:clear-reminders", () => {
    sessionStorage.removeItem(pendingKey);
    generation++;
    unavailable();
  });
  const lookReminders = async () => {
    if (active) return;
    active = true;
    const start = generation;
    try {
      const away = await ipcRenderer.invoke("tempo:window-away");
      if (!pending && !away) return;
      const response = await fetch("/api/flow/reach", {
        method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Tempo-Session": "1" },
        body: JSON.stringify({ op: "inbox" }), signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) return unavailable();
      const data = await response.json();
      if (generation !== start) return;
      if (!Array.isArray(data?.items)) return unavailable();
      if (pending && !observer) resolveNotice(data.items);
      if (!away) return;
      const folded = Array.from(document.querySelectorAll("button")).some(button =>
        button.textContent?.trim() === "A reminder is waiting");
      for (const item of dueReminders(data.items)) {
        if (generation !== start) return;
        const title = item.kind === "task" ? "Task reminder" : "Tempo Flow";
        const action = item.kind === "task" ? "Open task" : "Do now";
        await ipcRenderer.invoke("tempo:notify", title, folded ? "A reminder is waiting" : item.body, item.id, action);
      }
    } catch {
      if (generation === start) unavailable();
    } finally {
      active = false;
    }
  };
  ipcRenderer.on("tempo:open-reminder", (_, notice: { id: string } | string) => {
    generation++;
    finish();
    if (!notice || typeof notice === "string" || !notice.id) {
      location.assign("/today");
      return;
    }
    // Reload even on Tasks to discard filters and get the current account's rows.
    sessionStorage.setItem(pendingKey, notice.id);
    location.assign("/tasks");
  });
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
