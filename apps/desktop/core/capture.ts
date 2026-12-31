import { randomUUID } from "node:crypto";
import { safeStorage, session } from "electron";
import { Drafts, type Owner, pageRequest, same } from "./drafts";

export function captureService(
  dir: string,
  origin: () => string | null,
  close: () => void,
  refresh: () => void,
  onSignedOut: () => void = () => {},
  onAccountChange: () => void = () => {}
) {
  let owner: Owner | null = null;
  let epoch = 0;
  let busy = false;
  let waiting = false;
  let checkedAt = 0;
  let blocked = false;
  let paused = true;
  let saved = false;
  let storageUnavailable = false;
  let disconnected = false;
  let box = randomUUID();
  let version = 0;
  // Track editor identities, never their text. An input IPC can be in flight
  // when the account changes and the renderer receives its new version.
  const editors = new Map<number, Owner>();
  let status = "Checking your account…";
  let controller = new AbortController();
  const keptMessage = process.platform === "darwin" ? "Kept on this Mac." : "Kept on this device.";
  const drafts = new Drafts(dir, safeStorage);
  const ses = session.defaultSession;
  function ready() {
    return (
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text")
    );
  }
  function rotate() {
    box = randomUUID();
    version++;
  }
  function pause(message = "Checking your account…") {
    rotate();
    epoch++;
    controller.abort();
    controller = new AbortController();
    paused = true;
    status = message;
    checkedAt = 0;
    saved = false;
    refresh();
  }
  function reset() {
    clearTimeout(renewal);
    onAccountChange();
    close();
    owner = null;
    waiting = false;
    disconnected = false;
    pause();
  }
  function signedOut() {
    owner = null;
    if (!paused || !status.includes("Sign in")) pause(`${keptMessage} Sign in to send.`);
    onSignedOut();
  }
  function sentToSignIn(server: string, response: Response) {
    if (![301, 302, 303, 307, 308].includes(response.status)) return false;
    const location = response.headers.get("location");
    if (!location) return false;
    try {
      const path = new URL(location, server).pathname;
      return path === "/sign-in" || path.startsWith("/sign-in/");
    } catch {
      return false;
    }
  }
  // Pause delivery during rotation. A replacement cookie does not identify a new account.
  let renewal: NodeJS.Timeout | undefined;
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
    if (host !== domain && !host.endsWith(`.${domain}`)) return;
    pause();
    clearTimeout(renewal);
    renewal = setTimeout(() => void sync(), 0);
  });
  function keeping() {
    return !owner || paused;
  }
  function visible(): Owner | null {
    const server = origin();
    if (!server) return null;
    if (!keeping()) return owner;
    // A previous identity can restrict an offer, never authorize a read or send.
    return { server, user: "", box, heldFor: owner?.server === server ? owner.user : undefined };
  }
  function open() {
    editors.clear();
    if (keeping()) rotate();
    else pause();
  }
  function answer(id: string, accept: boolean) {
    if (owner && !paused && ready()) {
      try {
        drafts.answer(owner, id, accept);
        waiting = !!drafts.pending(owner);
        version++;
      } catch {
        return { ...state(), message: "Could not save. Keep this window open." };
      }
    }
    return state();
  }
  function state() {
    const target = visible();
    if (target && !editors.has(version)) {
      editors.set(version, {
        server: target.server,
        user: "",
        box: randomUUID(),
        heldFor: target.user || target.heldFor,
      });
    }
    return { version, offer: undefined as string | undefined, ...view() };
  }
  function view() {
    const target = visible();
    if (!target) return { message: status, locked: true, privateView: true, text: undefined };
    try {
      storageUnavailable = !ready();
      if (storageUnavailable)
        return { message: "Secure storage unavailable. Check your system keyring.", locked: true };
      const note = drafts.read(target);
      if (!target.user) {
        return {
          message: status.startsWith(keptMessage) ? status : keptMessage,
          locked: !!note?.pending,
          text: note?.text ?? "",
          canStart: !!note?.pending,
        };
      }
      const pending = drafts.pending(target);
      let message = "Write a note to save to Pages.";
      if (saved) message = "Saved to Pages.";
      if (note) message = "Draft saved on this device.";
      if (disconnected) message = keptMessage;
      if (pending)
        message = disconnected
          ? keptMessage
          : "Waiting for Tempo to confirm. Retrying automatically.";
      if (note?.refused) message = "Tempo could not save this note. Edit it and try again.";
      return {
        message,
        offer: drafts.offer(target),
        locked: !!note?.pending,
        text: note?.text ?? "",
        canStart: !!note?.pending,
      };
    } catch {
      storageUnavailable = true;
      return {
        message: "Stored notes could not be opened. Check your keyring and profile backup.",
        locked: true,
      };
    }
  }
  function persist(text: string, expected: number) {
    // IPC from this editor is ordered. Once its new version arrives we can
    // forget older versions. Never replay a late keystroke into a new draft.
    for (const key of editors.keys()) if (key < expected) editors.delete(key);
    if (expected === version) return edit(text, expected);
    const retired = editors.get(expected);
    if (!retired || !text) return false;
    try {
      if (!ready()) return false;
      drafts.edit(retired, text);
      refresh();
      return true;
    } catch {
      return false;
    }
  }
  function edit(text: string, expected = version) {
    if (expected !== version) return false;
    const target = visible();
    if (!target) return false;
    try {
      if (!ready()) return false;
      drafts.edit(target, text);
      saved = false;
      return true;
    } catch {
      return false;
    }
  }
  function another() {
    try {
      if (keeping()) rotate();
      else if (owner && ready()) drafts.setAside(owner);
    } catch {
      return { ...state(), message: "Could not start another note. Try again." };
    }
    return state();
  }
  function submit(text: string) {
    if (!text.trim()) return { ...state(), text: undefined, message: "Write a note first." };
    const target = visible();
    if (!target) return state();
    if (
      text.includes("```json tempo") ||
      new TextEncoder().encode(JSON.stringify(text)).length > 400000
    )
      return {
        locked: false,
        message: "Use plain text under 400 KB. Your draft has not been sent.",
      };
    try {
      if (!edit(text)) throw new Error();
      drafts.queue(target);
      if (target.user) {
        waiting = true;
        void sync();
      }
      return state();
    } catch {
      return { locked: false, message: "Could not save. Keep this window open." };
    }
  }
  async function post(server: string, path: string, body?: unknown, waitForAnswer = false) {
    return ses.fetch(server + path, {
      method: "POST",
      headers: { "X-Tempo-Session": "1", "Content-Type": "application/json" },
      credentials: "include",
      // The session check reads a sign-in redirect. A note send still refuses redirects.
      redirect: path === "/api/auth/insforge/refresh" ? "manual" : "error",
      cache: "no-store",
      bypassCustomProtocolHandlers: true,
      body: body ? JSON.stringify(body) : undefined,
      // A waiting note ends only when the server answers. A short timeout would
      // send the same id again while the first reply is still on its way.
      signal: waitForAnswer
        ? controller.signal
        : AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    });
  }
  function offline() {
    if (!paused) pause(keptMessage);
    disconnected = true;
    status = keptMessage;
    refresh();
  }
  async function sync(periodic = false) {
    if (
      periodic &&
      !storageUnavailable &&
      !waiting &&
      owner &&
      !paused &&
      Date.now() - checkedAt < 60000
    )
      return;
    const server = origin();
    if (!server || busy || blocked) return;
    busy = true;
    const start = epoch;
    let verified = false;
    try {
      const response = await post(server, "/api/auth/insforge/refresh");
      if (start !== epoch) return;
      if (response.status === 401 || sentToSignIn(server, response)) {
        signedOut();
        return;
      }
      if (!response.ok) {
        offline();
        return;
      }
      const user = ((await response.json()) as { user?: { id?: string } }).user?.id;
      if (start !== epoch) return;
      if (typeof user !== "string" || !user) {
        signedOut();
        return;
      }
      const current = { user, server };
      if (owner && !same(owner, current)) {
        reset();
      }
      checkedAt = Date.now();
      const restore = paused || !owner || storageUnavailable;
      owner = current;
      paused = false;
      disconnected = false;
      verified = true;
      if (restore) {
        rotate();
        refresh();
      }
      if (!ready()) return;
      const note = drafts.pending(current);
      waiting = !!note;
      if (!note) return;
      const sent = epoch;
      const result = await post(server, "/api/flow/pages", pageRequest(note), true);
      if (sent !== epoch) return;
      if (result.status === 401) {
        signedOut();
        return;
      }
      if ([400, 403, 404, 409, 413, 422].includes(result.status)) {
        drafts.refuse(current, note.id);
        waiting = !!drafts.pending(current);
        refresh();
        return;
      }
      if (!result.ok) return;
      const receipt = await result.json();
      if (sent === epoch && drafts.confirm(current, note.id, receipt)) {
        waiting = !!drafts.pending(current);
        saved = true;
        refresh();
      }
    } catch (error) {
      if (start !== epoch) return;
      // Electron session.fetch cancels a manual redirect instead of returning it.
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("Redirect was cancelled")) signedOut();
      else if (verified) {
        disconnected = true;
        refresh();
      } else offline();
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
        status = "Sign-out cleanup incomplete. Restart Tempo.";
        refresh();
      }
    );
  }
  function confirmedUser() {
    return !paused && owner?.server === origin() ? owner.user : undefined;
  }
  return { confirmedUser, open, answer, state, persist, edit, submit, another, sync, reset, signOut, pause, signedOut, offline };
}
