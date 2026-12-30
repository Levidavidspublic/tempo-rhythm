import { contextBridge, ipcRenderer } from "electron";

type Reminder = { id: string; body: string; kind: "task" | "start"; state: string };

// Notifications renders the inbox in server order. Keep duplicate labels distinct.
function dueReminders(root: ParentNode) {
  const cards = [];
  for (const section of Array.from(root.querySelectorAll("section"))) {
    const buttons = Array.from(section.querySelectorAll("button"));
    const find = (name: string) => buttons.find(button => button.textContent?.trim() === name);
    const text = section.querySelector("p")?.textContent?.trim();
    if (!text) continue;
    const open = find("Open task");
    if (section.querySelector("h2")?.textContent?.trim() === "Task reminder" && open)
      cards.push({ text, open });
    else if (find("Do now") && find("In 10 minutes")) cards.push({ text, open: null });
  }
  return cards;
}

function openReminder(root: ParentNode, inbox: Reminder[], id: string) {
  const item = inbox.find(row => row.id === id);
  if (!item) return false;
  const cards = dueReminders(root).filter(card => card.open && card.text === item.body.trim());
  const matching = inbox.filter(row => row.kind === "task" && row.body.trim() === item.body.trim());
  const button = cards[matching.indexOf(item)]?.open;
  if (!button || matching.length !== cards.length) return false;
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
  let pending = sessionStorage.getItem(pendingKey);
  let inbox: Reminder[] = [];
  let active = false;
  let generation = 0;
  ipcRenderer.on("tempo:clear-reminders", () => {
    sessionStorage.removeItem(pendingKey);
    generation++;
    pending = null;
    inbox = [];
  });
  const tryPending = () => {
    if (!pending || !inbox.length || location.pathname !== "/notifications") return;
    if (openReminder(document, inbox, pending)) {
      sessionStorage.removeItem(pendingKey);
      pending = null;
    }
  };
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
      if (!response.ok) return;
      const data = await response.json();
      if (generation !== start || !Array.isArray(data?.items)) return;
      inbox = data.items.filter((row: Reminder) => row && typeof row.id === "string" && row.id &&
        typeof row.body === "string" && row.state === "sent" && (row.kind === "task" || row.kind === "start"));
      tryPending();
      if (!away) return;
      const folded = Array.from(document.querySelectorAll("button")).some(button =>
        button.textContent?.trim() === "A reminder is waiting");
      for (const item of inbox) {
        if (generation !== start) return;
        await ipcRenderer.invoke("tempo:notify", "Tempo Flow", folded ? "A reminder is waiting" : item.body, item.id);
      }
    } catch {
      // The next check retries when the connection returns.
    } finally {
      active = false;
    }
  };
  ipcRenderer.on("tempo:open-reminder", (_, notice: { id: string } | string) => {
    if (typeof notice === "string") {
      dueReminders(document).find(card => card.text === notice)?.open?.click();
      return;
    }
    if (!notice?.id) return;
    inbox = [];
    pending = notice.id;
    sessionStorage.setItem(pendingKey, pending);
    if (location.pathname !== "/notifications") location.assign("/notifications");
    else void lookReminders();
  });
  const startReminders = () => {
    void lookReminders();
    setInterval(() => void lookReminders(), 15000);
    new MutationObserver(tryPending).observe(document.documentElement, {
      childList: true, subtree: true, characterData: true
    });
    document.addEventListener("visibilitychange", () => void lookReminders());
    window.addEventListener("blur", () => void lookReminders());
    ipcRenderer.on("tempo:window-away", () => void lookReminders());
  };
  if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", startReminders);
  else startReminders();
}
