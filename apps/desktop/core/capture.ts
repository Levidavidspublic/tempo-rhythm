import { safeStorage, session } from "electron";
import { Drafts, type Owner, pageRequest, same } from "./drafts";

export function captureService(
  dir: string,
  origin: () => string | null,
  close: () => void,
  refresh: () => void
) {
  let owner: Owner | null = null;
  let epoch = 0;
  let busy = false;
  let waiting = false;
  let checkedAt = 0;
  let blocked = false;
  let controller = new AbortController();
  const drafts = new Drafts(dir, safeStorage);
  const ses = session.defaultSession;
  function ready() {
    return (
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text")
    );
  }
  function reset() {
    epoch++;
    controller.abort();
    controller = new AbortController();
    owner = null;
    checkedAt = 0;
    waiting = false;
    close();
  }
  // Never inspect cookie contents. Invalidate in-flight work on session rotation.
  ses.cookies.on("changed", (_, cookie) => {
    const server = origin();
    if (
      !server ||
      !cookie.domain ||
      !["insforge_access_token", "insforge_refresh_token"].includes(cookie.name)
    )
      return;
    const host = new URL(server).hostname;
    const domain = cookie.domain.replace(/^\./, "");
    if (host === domain || host.endsWith(`.${domain}`)) reset();
  });
  function state() {
    if (!owner)
      return {
        message: "Sign in to Tempo to use Quick capture. Retrying automatically.",
        locked: true,
      };
    try {
      if (ready()) {
        const note = drafts.read(owner);
        return {
          message: note?.pending
            ? "Waiting for Tempo to confirm. Retrying automatically."
            : "Your draft is stored on this device.",
          locked: !!note?.pending,
          text: note?.text ?? "",
        };
      }
    } catch {}
    return { message: "Unlock your system keyring to use Quick capture.", locked: true };
  }
  function edit(text: string) {
    if (!owner || !ready()) return false;
    try {
      drafts.edit(owner, text);
      return true;
    } catch {
      return false;
    }
  }
  function submit(text: string) {
    if (!owner || !text.trim())
      return { ...state(), text: undefined, message: "Write a note first." };
    if (text.includes("```json tempo") || new TextEncoder().encode(text).length > 400000)
      return {
        locked: false,
        message: "Use plain text under 400 KB. Your draft has not been sent.",
      };
    try {
      if (!edit(text)) throw new Error();
      drafts.queue(owner);
      waiting = true;
      void sync();
      return state();
    } catch {
      return { locked: false, message: "Could not save. Keep this window open." };
    }
  }
  async function post(server: string, path: string, body?: unknown) {
    return ses.fetch(server + path, {
      method: "POST",
      headers: { "X-Tempo-Session": "1", "Content-Type": "application/json" },
      credentials: "include",
      redirect: "error",
      cache: "no-store",
      bypassCustomProtocolHandlers: true,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    });
  }
  async function sync(periodic = false) {
    if (periodic && !waiting && owner && Date.now() - checkedAt < 60000) return;
    const server = origin();
    if (!server || busy || blocked) return;
    busy = true;
    const start = epoch;
    try {
      const response = await post(server, "/api/auth/insforge/refresh");
      if (start !== epoch) return;
      if (response.status === 401) {
        if (owner) reset();
        return;
      }
      if (!response.ok) return;
      const user = ((await response.json()) as { user?: { id?: string } }).user?.id;
      if (start !== epoch || typeof user !== "string" || !user) return;
      const current = { user, server };
      if (owner && !same(owner, current)) reset();
      checkedAt = Date.now();
      if (!owner) {
        owner = current;
        refresh();
      }
      if (!ready()) return;
      const note = drafts.read(current);
      waiting = !!note?.pending;
      if (!note?.pending) return;
      const sent = epoch;
      const result = await post(server, "/api/flow/pages", pageRequest(note));
      if (!result.ok) return;
      const receipt = await result.json();
      if (sent === epoch && drafts.confirm(current, note.id, receipt)) {
        waiting = false;
        refresh();
      }
    } catch {
      // No confirmed save. Leave the encrypted record in place.
    } finally {
      busy = false;
    }
  }
  function signOut(server: string) {
    blocked = true;
    reset();
    void Promise.all([ses.clearStorageData({ origin: server }), ses.clearCache()]).then(
      () => {
        blocked = false;
      },
      () => {
        blocked = true;
      }
    );
  }
  return { state, edit, submit, sync, reset, signOut };
}
