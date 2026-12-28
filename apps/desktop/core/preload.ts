import { contextBridge, ipcRenderer } from "electron";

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
    const invoke = (action: string, value = "") => ipcRenderer.invoke("tempo:local", action, value);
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
      void ipcRenderer.invoke("tempo:edit", text).then((result) => {
        if (editing && !note.disabled && note.value === text) status.textContent = result;
      });
    }
    function update(state: {
      message: string;
      text?: string;
      locked: boolean;
      canStart?: boolean;
      privateView?: boolean;
    }) {
      status.textContent = state.message;
      field("another").hidden = !state.canStart;
      const returning = note.hidden;
      note.hidden = !!state.privateView;
      if (!editing && state.text !== undefined && note.value !== state.text)
        note.value = state.text;
      note.disabled = send.disabled = state.locked;
      if (!state.locked) {
        if (returning && editing && note.value !== state.text) persist();
        note.focus();
      }
    }
    field("another").addEventListener("click", () => void invoke("another").then(update));
    ipcRenderer.on("tempo:state", (_, state) => update(state));
    void invoke("read").then(update);
    note.addEventListener("input", () => {
      editing = true;
      persist();
    });
    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (send.disabled) return;
      send.disabled = note.disabled = true;
      void invoke("send", note.value).then((state) => {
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
  // The web app never calls tempoShell. Watch the reminder card and notify once, only when this window is not in front.
  // Electron can keep document.hasFocus() true after minimize, so ask the shell whether the window is in front.
  const seenReminders = new Set<string>();
  const away = async () => Boolean(await ipcRenderer.invoke("tempo:window-away"));
  const lookReminders = async () => {
    const found: string[] = [];
    for (const section of Array.from(document.querySelectorAll("section"))) {
      const labels = Array.from(section.querySelectorAll("button")).map((button) => button.textContent?.trim());
      if (!labels.includes("Do now") || !labels.includes("In 10 minutes")) continue;
      const text = section.querySelector("p")?.textContent?.trim();
      if (text) found.push(text);
    }
    if (Array.from(document.querySelectorAll("button")).some((button) => button.textContent?.trim() === "A reminder is waiting"))
      found.push("A reminder is waiting");
    if (!found.length || !(await away())) return;
    for (const text of found) {
      if (seenReminders.has(text)) continue;
      const shown = await ipcRenderer.invoke("tempo:notify", "Tempo Flow", text);
      if (shown) seenReminders.add(text);
    }
  };
  const startReminders = () => {
    void lookReminders();
    new MutationObserver(() => void lookReminders()).observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    document.addEventListener("visibilitychange", () => void lookReminders());
    window.addEventListener("blur", () => void lookReminders());
    ipcRenderer.on("tempo:window-away", () => void lookReminders());
  };
  if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", startReminders);
  else startReminders();
}
