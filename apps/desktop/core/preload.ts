import { contextBridge, ipcRenderer } from "electron";

type Reminder = { id: string; dueAt?: number; targetId?: string; body: string; kind: "task" | "start"; state: string };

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
    // A connection change clears the visible box. A rejected write can
    // still be retried locally against its retired editor, never a new one.
    let failed: { text: string; version: number } | undefined;
    function persist() {
      const text = note.value;
      const current = version;
      void ipcRenderer.invoke("tempo:edit", text, current).then((result) => {
        failed = text && result === "Could not save. Keep this window open." ? { text, version: current } : undefined;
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
    ipcRenderer.on("tempo:save-draft", () => {
      if (editing && !note.disabled) persist();
      else if (failed) void ipcRenderer.invoke("tempo:edit", failed.text, failed.version);
    });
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
        if (state.canStart) {
          editing = false;
          failed = undefined;
        }
        update(state);
      });
    });
  });
} else if (process.isMainFrame) {
  // The Workspace removes its tab record when its last draft clears.
  // Its unload guard deliberately excludes Coach because it survives a
  // reload in this tab. Quitting the desktop app also closes the tab.
  // Only current draft text can acknowledge an edit. Ignore base values,
  // schedules, selections, timer labels and other metadata.
  type Slot = { id: string; pageBody: boolean; coach: boolean; text: string };
  // Pages serializes a final line ending that its editor can omit.
  function pageText(text: string) {
    return text.replace(/(?:\r\n|[\r\n])$/, "");
  }
  function tabDrafts() {
    try {
      const flow = sessionStorage.getItem("tempo:flow:tab:v1");
      const task = sessionStorage.getItem("tempo:tasks:draft");
      const dump = sessionStorage.getItem("tempo:brain-dump:session");
      const words = new Map<string, Slot | null>();
      const pageWords = new Map<string, Slot | null>();
      const present = new Set<string>();
      function add(scope: string, key: string, text: unknown, base?: string) {
        const id = JSON.stringify([scope, key]);
        present.add(id);
        if (typeof text !== "string" || !text || text === base) return;
        // Identical text in separate records is ambiguous.
        const slot = {
          id, text,
          pageBody: scope.startsWith("page:") && key === "body",
          coach: scope.startsWith("tempo:coach:") && key === "body",
        };
        words.set(text, words.has(text) ? null : slot);
        const keyText = pageText(text);
        pageWords.set(keyText, pageWords.has(keyText) || !slot.pageBody ? null : slot);
      }
      if (flow) {
        const data = JSON.parse(JSON.parse(flow).data);
        for (const [scope, page] of data.pages) {
          add(scope, "title", page.title, page.base?.title);
          add(scope, "body", page.body, page.base?.body);
          add(scope, "inline", page.inline);
        }
        add("capture", "text", data.capture?.text);
      }
      if (task) {
        const { draft } = JSON.parse(task);
        add("task", "title", draft.title);
        add("task", "checklistText", draft.checklistText);
      }
      if (dump) add("brain-dump", "draft", JSON.parse(dump).draft);
      return { words, pageWords, present, active: !!(flow || task || dump) };
    } catch {
      return undefined;
    }
  }

  const editors = 'textarea, input:not([type]), input[type="text"], [contenteditable="true"]';
  let baseline = new WeakMap<HTMLElement, string>();
  type Edit = { text: string; slot?: string; practice?: boolean; sawRecord: boolean };
  const edits = new Map<HTMLElement, Edit>();
  let dirty = false;
  let previous: ReturnType<typeof tabDrafts>;
  let blocked = false;
  const richPage = ".page-sheet .page-paper [contenteditable=true]";
  const pageSource = ".page-sheet .page-source textarea";
  function structured(field: HTMLElement) {
    return field.matches?.(richPage) && field.childElementCount > 0;
  }
  function value(field: HTMLElement) {
    // textContent drops block boundaries. Keep a local snapshot so even a
    // new empty paragraph after a matched draft invalidates its proof.
    if (structured(field)) return field.innerHTML;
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
  function inspect(field: HTMLElement) {
    if (!baseline.has(field)) {
      baseline.set(field, "defaultValue" in field ? String(field.defaultValue) : "");
    }
    const text = value(field);
    if (text === baseline.get(field)) {
      edits.delete(field);
    } else if (edits.get(field)?.text !== text) {
      // Every change, including dictation, needs fresh evidence.
      edits.set(field, { text, sawRecord: !!previous?.active });
    }
  }
  function mirrors(fields: HTMLElement[]) {
    const sheet = fields[0]?.closest?.(".page-sheet");
    return sheet && fields.length === 2 && fields.every(field => field.closest(".page-sheet") === sheet) &&
      fields.some(field => field.matches(".page-paper [contenteditable=true]")) &&
      fields.some(field => field.matches(".page-source textarea"));
  }
  function checkEdits() {
    const stored = tabDrafts();
    const fields = Array.from(document.querySelectorAll<HTMLElement>(editors));
    for (const field of fields) inspect(field);
    const veto = !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    if (!stored) {
      report(true);
      return true;
    }
    const pending = veto || stored.active;
    for (const [field, edit] of edits) {
      const original = baseline.get(field);
      // Sending a restored Coach message clears that exact draft and box.
      if (edit.text === "" && original && previous?.words.get(original)?.coach &&
          (location.pathname === "/coach" || location.pathname === "/chat") &&
          !stored.words.has(original) && field.matches?.("textarea") &&
          fields.filter(other => baseline.get(other) === original).length === 1) {
        baseline.set(field, "");
        edits.delete(field);
        continue;
      }
      const source = field.matches?.(pageSource);
      const body = source || field.matches?.(richPage);
      // Blocks renders exactly one Markdown source alongside its rich view.
      // Only a fresh edit of that same source can confirm the rich snapshot.
      const sources = structured(field) ? field.closest(".page-sheet")?.querySelectorAll<HTMLTextAreaElement>(pageSource) : undefined;
      const mirror = sources?.length === 1 ? sources[0] : undefined;
      const text = mirror ? value(mirror) : edit.text;
      const key = body ? pageText(text) : text;
      const index = body ? "pageWords" : "words";
      let slot = key ? stored[index].get(key) : undefined;
      // A textarea exposes CRLF as LF. No other whitespace is optional
      // in the Markdown, including the very last newline.
      if ((source || mirror) && slot?.text.replace(/\r\n?/g, "\n") !== text) slot = undefined;
      if (structured(field) && (!mirror || !edits.has(mirror))) slot = undefined;
      const localStep = field.closest?.('[data-component="StepsCard"]');
      if (stored.active) {
        edit.sawRecord = true;
        edit.practice = false;
        // A replacement in the same slot revokes the old match.
        if (edit.slot && stored.present.has(edit.slot) && slot?.id !== edit.slot) edit.slot = undefined;
        if (field.isConnected && !localStep && slot && !previous?.[index].has(key)) {
          const same = fields.filter(other => (body ? pageText(value(other)) : value(other)) === key);
          if ((same.length === 1 && same[0] === (mirror ?? field)) || (slot.pageBody && mirrors(same))) {
            edit.slot = slot.id;
          }
        }
      }
      // Practice Journal has no tab record. Keep its single-editor
      // guard separate from any transition involving a stored draft.
      if (veto && !edit.sawRecord && edits.size === 1 && field.isConnected && !localStep &&
          (location.pathname === "/journal" || (location.pathname === "/tasks" && !edit.text))) {
        edit.practice = true;
      }
      if (pending) continue;
      if (edit.slot || (edit.practice && blocked)) {
        baseline.set(field, edit.text);
        edits.delete(field);
      }
    }
    blocked = veto;
    previous = stored;
    report(pending || edits.size > 0);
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
          if (baseline.has(field) && (!edits.has(field) || value(field) !== baseline.get(field))) {
            inspect(field);
          }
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
      const away = await ipcRenderer.invoke("tempo:window-away", "inbox");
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
      const unique = new Map<string, Reminder>();
      for (const item of dueReminders(data.items)) {
        const due = Number.isSafeInteger(item.dueAt) ? item.dueAt : undefined;
        unique.set(JSON.stringify([item.id, due]), { ...item, dueAt: due });
      }
      const waiting = Array.from(unique.values(), item => [item.id, item.dueAt ?? null]);
      await ipcRenderer.invoke("tempo:waiting", waiting, away.version);
      let offered = 0;
      for (const item of unique.values()) {
        if (generation !== start) return;
        const title = item.kind === "task" ? "Task reminder" : "Tempo Flow";
        const action = item.kind === "task" ? "Open task" : "Do now";
        const accepted = await ipcRenderer.invoke("tempo:notify", title, folded ? "A reminder is waiting" : item.body, item.id, action, item.targetId, item.dueAt, away.version);
        if (accepted && ++offered >= 20) break;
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
