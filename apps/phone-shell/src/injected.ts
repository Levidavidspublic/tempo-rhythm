import type { Home } from "./address";

export function bridgeScript(home: Home, development: boolean): string {
  const origin = JSON.stringify(home.origin);
  const host = JSON.stringify(home.host);
  const protocol = JSON.stringify(home.protocol);
  const dev = development ? "true" : "false";
  return `(() => {
    if (window.top !== window) return;
    const homeOrigin = ${origin};
    const homeHost = ${host};
    const homeProtocol = ${protocol};
    const development = ${dev};
    const local = location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname === "10.0.2.2";
    const allowed = location.host === homeHost && location.protocol === homeProtocol && (location.protocol === "https:" || (development && local && location.protocol === "http:"));
    if (!allowed || location.origin !== homeOrigin) return;
    const send = (message) => {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
    };
    const fieldKey = (el) => {
      if (!el || el.disabled || el.readOnly) return "";
      const type = (el.getAttribute("type") || "").toLowerCase();
      if (type === "password" || type === "hidden") return "";
      if (el.closest("[data-shell-ignore]")) return "";
      return (el.getAttribute("name") || el.id || el.getAttribute("aria-label") || el.tagName) + ":" + (el.className || "");
    };
    const collect = () => {
      const fields = {};
      document.querySelectorAll("textarea, input").forEach((el) => {
        const key = fieldKey(el);
        if (!key) return;
        fields[key] = el.value || "";
      });
      send({ type: "draft", fields });
    };
    const historyState = () => send({ type: "history", canGoBack: history.length > 1 });
    const keepVisible = () => {
      const active = document.activeElement;
      if (active && active.scrollIntoView) active.scrollIntoView({ block: "center", inline: "nearest" });
      document.querySelectorAll('a[href="tel:101"], a[href="tel:1201"]').forEach((link) => {
        link.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    };
    document.addEventListener("input", collect, true);
    document.addEventListener("focusin", keepVisible, true);
    window.visualViewport && window.visualViewport.addEventListener("resize", keepVisible);
    window.addEventListener("popstate", historyState);
    const path = location.pathname;
    if (path === "/sign-in") send({ type: "signed-out" });
    const pull = async () => {
      try {
        const headers = { "content-type": "application/json", "x-tempo-session": "1" };
        const inbox = await fetch("/api/flow/reach", { method: "POST", credentials: "include", headers, body: JSON.stringify({ op: "inbox" }) });
        const settings = await fetch("/api/flow/reach", { method: "POST", credentials: "include", headers, body: JSON.stringify({ op: "settings" }) });
        if (!inbox.ok || !settings.ok) return;
        const inboxBody = await inbox.json();
        const settingsBody = await settings.json();
        const items = Array.isArray(inboxBody.items) ? inboxBody.items.map((item) => ({
          id: String(item.id || ""),
          kind: String(item.kind || ""),
          dueAt: Number(item.dueAt),
          targetId: item.targetId == null ? null : String(item.targetId),
          state: String(item.state || ""),
        })) : [];
        const waiting = Array.isArray(inboxBody.waiting) ? inboxBody.waiting : [];
        send({ type: "reminders", items: items.concat(waiting), settings: settingsBody.settings || null });
      } catch {}
    };
    send({ type: "ready" });
    historyState();
    pull();
    setInterval(pull, 60000);
    window.__tempoShell = {
      restore(fields) {
        if (!fields || location.origin !== homeOrigin) return;
        Object.entries(fields).forEach(([key, value]) => {
          document.querySelectorAll("textarea, input").forEach((el) => {
            if (fieldKey(el) !== key) return;
            if (el.value) return;
            const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
            setter ? setter.call(el, value) : (el.value = value);
            el.dispatchEvent(new Event("input", { bubbles: true }));
          });
        });
      },
      fillShare(text) {
        const area = document.querySelector(".capture textarea");
        if (!area || location.pathname !== "/brain-dump") return false;
        const proto = HTMLTextAreaElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        const next = area.value ? area.value + "\\n" + text : text;
        setter ? setter.call(area, next) : (area.value = next);
        area.dispatchEvent(new Event("input", { bubbles: true }));
        area.focus();
        return true;
      },
      clearLocal() {
        try { localStorage.clear(); sessionStorage.clear(); } catch {}
      },
    };
  })(); true;`;
}

export function restoreScript(fields: Record<string, string>): string {
  return `window.__tempoShell && window.__tempoShell.restore(${JSON.stringify(fields)}); true;`;
}

export function fillShareScript(text: string): string {
  return `window.__tempoShell && window.__tempoShell.fillShare(${JSON.stringify(text)}); true;`;
}

export function clearLocalScript(): string {
  return `window.__tempoShell && window.__tempoShell.clearLocal(); true;`;
}
