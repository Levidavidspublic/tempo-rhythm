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
  // The Workspace removes its tab record when its last draft clears.
  // Its unload guard deliberately excludes Coach because it survives a
  // reload in this tab. Quitting the desktop app also closes the tab.
  function tabDrafts() {
    try {
      const flow = sessionStorage.getItem("tempo:flow:tab:v1");
      const task = sessionStorage.getItem("tempo:tasks:draft");
      const dump = sessionStorage.getItem("tempo:brain-dump:session");
      const pages = flow ? JSON.parse(JSON.parse(flow).data).pages : [];
      const coach = pages.some(([scope]: [string]) => scope.startsWith("tempo:coach:"));
      return { flow, task, dump, coach, active: !!(flow || task || dump) };
    } catch {
      return undefined;
    }
  }

  const editors = 'textarea, input:not([type]), input[type="text"], [contenteditable="true"]';
  let baseline = new WeakMap<HTMLElement, string>();
  const edits = new Map<HTMLElement, { text: string; guarded?: string }>();
  let dirty = false;
  let previous: ReturnType<typeof tabDrafts>;
  let blocked = false;
  let changed: HTMLElement | undefined;
  function value(field: HTMLElement) {
    return "value" in field ? String(field.value) : field.textContent ?? "";
  }
  function remember(field: HTMLElement) {
    if (!baseline.has(field)) baseline.set(field, value(field));
  }
  function report(pending: boolean) {
    if (pending === dirty) return;
    dirty = pending;
    void ipcRenderer.invoke("tempo:dirty", dirty);
  }
  function inspect(field: HTMLElement, sent = false) {
    // A control edited before its insertion was observed may already
    // contain new words. Prefer its original DOM value in that case.
    if (!baseline.has(field)) {
      baseline.set(field, "defaultValue" in field ? String(field.defaultValue) : "");
    }
    const text = value(field);
    if (sent && !text && !edits.has(field)) baseline.set(field, "");
    if (text === baseline.get(field)) {
      edits.delete(field);
      if (changed === field) changed = undefined;
    } else if (edits.get(field)?.text !== text) {
      changed = field;
      edits.set(field, { text, guarded: edits.get(field)?.guarded });
    }
  }
  function checkEdits() {
    const stored = tabDrafts();
    const sent = previous?.coach && stored?.coach === false;
    for (const field of Array.from(document.querySelectorAll<HTMLElement>(editors))) inspect(field, sent);
    const veto = !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    const pending = veto || stored?.active;
    // An unrelated edit must not be acknowledged just because another
    // field had an active draft. Follow writes and guard transitions.
    const written = stored && (
      (stored.flow && stored.flow !== previous?.flow) ||
      (stored.task && stored.task !== previous?.task) ||
      (stored.dump && stored.dump !== previous?.dump)
    );
    if (changed?.isConnected) {
      const edit = edits.get(changed);
      // In a practice workspace the guard is the only signal. Keep
      // following the same field while that guard remains active.
      if (edit && (written || (veto && (!blocked || edit.guarded !== undefined)))) {
        edit.guarded = edit.text;
        changed = undefined;
      }
    }
    if (stored && !pending) {
      for (const [field, edit] of edits) {
        if (edit.guarded !== edit.text) continue;
        baseline.set(field, edit.text);
        edits.delete(field);
      }
    }
    blocked = veto;
    if (stored) previous = stored;
    report(!stored || !!pending || edits.size > 0);
    return dirty;
  }

  function visit(root: Document | HTMLElement, action: (field: HTMLElement) => void) {
    if ("matches" in root && root.matches(editors)) action(root);
    for (const field of Array.from(root.querySelectorAll<HTMLElement>(editors))) action(field);
  }
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (node instanceof HTMLElement) visit(node, remember);
      }
      for (const node of Array.from(record.removedNodes)) {
        if (!(node instanceof HTMLElement)) continue;
        visit(node, field => {
          // A programmatic write can be followed immediately by unmount.
          if (baseline.has(field) && !edits.has(field)) inspect(field);
          if (field === changed) changed = undefined;
        });
      }
    }
  }).observe(document, { childList: true, subtree: true });
  window.addEventListener("beforeinput", event => {
    if (event.isTrusted && event.target) remember(event.target as HTMLElement);
  }, true);
  window.addEventListener("input", event => {
    if (!event.isTrusted || !event.target) return;
    inspect(event.target as HTMLElement);
    checkEdits();
    // React writes the tab draft after the capture phase.
    queueMicrotask(checkEdits);
  }, true);
  window.addEventListener("blur", checkEdits, true);
  window.addEventListener("submit", checkEdits, true);
  setInterval(checkEdits, 250);
  ipcRenderer.on("tempo:check", () => {
    void ipcRenderer.invoke("tempo:checked", checkEdits());
  });
  window.addEventListener("DOMContentLoaded", () => {
    visit(document, remember);
    void ipcRenderer.invoke("tempo:watch");
    checkEdits();
  });
  ipcRenderer.on("tempo:signed-out", () => {
    sessionStorage.clear();
    edits.clear();
    baseline = new WeakMap();
    previous = undefined;
    changed = undefined;
    blocked = false;
    report(false);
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
