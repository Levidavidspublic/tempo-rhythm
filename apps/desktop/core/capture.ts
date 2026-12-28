import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { safeStorage, session } from "electron";
import { Drafts, type Owner, pageRequest, same } from "./drafts";
import { atomicWrite } from "./store";

export function captureService(
  dir: string,
  origin: () => string | null,
  close: () => void,
  refresh: () => void,
  onSignedOut: () => void = () => {}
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
  let heldFor: string | null = null;
  let lastUser: string | null = null;
  let reveal = true;
  let status = "Checking your account…";
  let controller = new AbortController();
  const keptMessage = process.platform === "darwin" ? "Kept on this Mac." : "Kept on this device.";
  const drafts = new Drafts(dir, safeStorage);
  const heldPath = join(dir, "held-for");
  const lastPath = join(dir, "last-owner");
  const ses = session.defaultSession;
  function readHeldFor() {
    try {
      if (!existsSync(heldPath)) return null;
      const value = safeStorage.decryptString(readFileSync(heldPath)).trim();
      return value || null;
    } catch {
      return null;
    }
  }
  function writeHeldFor(user: string | null) {
    heldFor = user;
    try {
      atomicWrite(heldPath, safeStorage.encryptString(user ?? ""));
    } catch {
      storageUnavailable = true;
    }
  }
  heldFor = readHeldFor();
  function readLast() {
    try {
      if (!existsSync(lastPath)) return null;
      const value = safeStorage.decryptString(readFileSync(lastPath)).trim();
      return value || null;
    } catch {
      return null;
    }
  }
  function writeLast(user: string | null) {
    lastUser = user;
    try {
      atomicWrite(lastPath, safeStorage.encryptString(user ?? ""));
    } catch {
      storageUnavailable = true;
    }
  }
  lastUser = readLast();
  function ready() {
    return (
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text")
    );
  }
  function rememberHolder() {
    if (owner && !heldFor) writeHeldFor(owner.user);
  }
  function pause(message = "Checking your account…") {
    rememberHolder();
    reveal = false;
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
    close();
    owner = null;
    waiting = false;
    disconnected = false;
    pause();
  }
  function signedOut() {
    writeLast(null);
    pause(`${keptMessage} Sign in to send.`);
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
  function holder(): Owner | null {
    const server = origin();
    return server ? { server, user: "" } : null;
  }
  function keeping() {
    return !owner || paused;
  }
  // After a restart the account cannot be confirmed until the server answers.
  // The last account on this device still sees its own waiting note.
  function visible(): Owner | null {
    const server = origin();
    if (!server) return null;
    if (keeping() && reveal && lastUser) return { server, user: lastUser };
    if (keeping()) return holder();
    return owner;
  }
  function state() {
    if (keeping()) {
      const hold = visible();
      if (!hold) return { message: status, locked: true, privateView: true, text: undefined };
      try {
        storageUnavailable = !ready();
        if (storageUnavailable)
          return { message: "Secure storage unavailable. Check your system keyring.", locked: true };
        const note = drafts.read(hold);
        return {
          message: status.startsWith(keptMessage) ? status : keptMessage,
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
    if (!owner) return { message: status, locked: true, privateView: true, text: undefined };
    try {
      storageUnavailable = !ready();
      if (storageUnavailable)
        return { message: "Secure storage unavailable. Check your system keyring.", locked: true };
      const note = drafts.read(owner);
      const pending = drafts.pending(owner);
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
  function edit(text: string) {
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
      if (owner && !paused && ready()) drafts.setAside(owner);
    } catch {
      return { ...state(), message: "Could not start another note. Try again." };
    }
    return state();
  }
  function submit(text: string) {
    if (!text.trim()) return { ...state(), text: undefined, message: "Write a note first." };
    if (keeping()) {
      const hold = visible();
      if (!hold) return state();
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
        drafts.queue(hold);
        return state();
      } catch {
        return { locked: false, message: "Could not save. Keep this window open." };
      }
    }
    if (!owner || paused) return state();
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
      drafts.queue(owner);
      waiting = true;
      void sync();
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
        rememberHolder();
        reset();
      }
      checkedAt = Date.now();
      const restore = paused || !owner || storageUnavailable;
      owner = current;
      paused = false;
      disconnected = false;
      reveal = true;
      writeLast(current.user);
      if (restore) refresh();
      if (!ready()) return;
      const hold = holder();
      if (hold && (!heldFor || heldFor === current.user)) {
        drafts.claim(hold, current);
        writeHeldFor(null);
      }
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
      else offline();
    } finally {
      busy = false;
    }
  }
  function signOut(server: string) {
    rememberHolder();
    writeLast(null);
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
  return { state, edit, submit, another, sync, reset, signOut, pause, signedOut, offline };
}
