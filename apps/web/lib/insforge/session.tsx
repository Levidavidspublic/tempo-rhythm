"use client";

import { usePathname } from "next/navigation";
import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { personChanged } from "../access/person-changed";
import { adoptTab } from "../tab-state";
import { makeInsforgeSessionSource } from "./client";

/**
 * InsForge sign-in session verified against the server's SSR cookies.
 * The provider holds only the session status and user identity.
 */
export type InsforgeSession =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; uid: string; email: string };

type CurrentUserResult = {
  data: { user: { id?: string | null; email?: string | null } | null } | null;
  error: unknown;
};

export type InsforgeSessionAuth = {
  getCurrentUser(): Promise<CurrentUserResult>;
  subscribe(listener: () => void): () => void;
  /** Hears and tells the other tabs whose session the server has clearly ended. */
  endedChannel?(onEnded: (id: unknown) => void): { tell(id: string): void; close(): void };
};

export type InsforgeSessionStore = {
  getSnapshot(): InsforgeSession;
  subscribe(listener: () => void): () => void;
  reconnecting(): boolean;
  refetch(): void;
  start(): void;
  stop(): void;
};

const LOADING: InsforgeSession = { status: "loading" };
const SIGNED_OUT: InsforgeSession = { status: "signedOut" };

/** Maps one `getCurrentUser()` answer to a session. An error or a user without an id is signed out. */
export function sessionFromCurrentUser(result: CurrentUserResult): InsforgeSession {
  if (result.error) return SIGNED_OUT;
  const user = result.data?.user;
  const uid = user?.id?.trim();
  if (!uid) return SIGNED_OUT;
  return { status: "signedIn", uid, email: user?.email?.trim() ?? "" };
}

function sameSession(a: InsforgeSession, b: InsforgeSession): boolean {
  if (a.status !== b.status) return false;
  if (a.status === "signedIn" && b.status === "signedIn") {
    return a.uid === b.uid && a.email === b.email;
  }
  return true;
}

/**
 * React-free session store. Starts `loading`. `start()` reads the current user once and re-reads
 * it on invalidation. Only the newest read publishes. `null` auth (client not configured) is
 * signed out. A failed recheck preserves the last verified identity for up to 55 seconds and retries. A clear answer
 * counts at once, in every tab. `stop()` unsubscribes and ignores answers that arrive later.
 */
export function createInsforgeSessionStore(
  auth: InsforgeSessionAuth | null,
  onError?: (error: unknown) => void
): InsforgeSessionStore {
  let snapshot: InsforgeSession = auth ? LOADING : SIGNED_OUT;
  const listeners = new Set<() => void>();
  let unsubscribe: (() => void) | null = null;
  let tabs: ReturnType<NonNullable<InsforgeSessionAuth["endedChannel"]>> | undefined;
  let generation = 0;
  let readSequence = 0;
  let attempts = 0;
  let looks = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let privacyTimer: ReturnType<typeof setTimeout> | undefined;

  let person: string | null | undefined;
  const set = (next: InsforgeSession) => {
    if (sameSession(snapshot, next)) return;
    snapshot = next;
    // Not while nobody can say who it is: the same person can come back.
    if (next.status !== "loading") {
      const uid = next.status === "signedIn" ? next.uid : null;
      if (person !== undefined && person !== uid) personChanged();
      person = uid;
    }
    for (const listener of listeners) listener();
  };

  const read = async (readGeneration: number) => {
    if (!auth) return;
    clearTimeout(timer);
    const sequence = ++readSequence;
    let next: InsforgeSession;
    let failure: unknown;
    try {
      const result = await auth.getCurrentUser();
      if (result.error) failure = result.error;
      next = sessionFromCurrentUser(result);
    } catch (error) {
      failure = error;
      next = SIGNED_OUT;
    }
    if (readGeneration !== generation || sequence !== readSequence) return;
    const previous = attempts;
    attempts = failure === undefined ? 0 : attempts + 1;
    // A stalled request must not keep private content visible indefinitely.
    // Retry attempts never extend the last successful verification.
    if (!attempts) {
      clearTimeout(privacyTimer);
      privacyTimer = next.status === "signedIn" ? setTimeout(() => set(LOADING), 55_000) : undefined;
    }
    const keep = attempts > 0 && privacyTimer !== undefined;
    const delay = attempts ? Math.min(20_000, 1000 * 2 ** (attempts - 1)) : 35_000;
    if (attempts || next.status === "signedIn") {
      timer = setTimeout(() => void read(readGeneration), delay);
    }
    if (!keep && next.status === "signedIn") {
      // Two looks a second apart. After that the screens open, and what was saved waits unseen.
      const adopted = adoptTab(next.uid, looks >= 2);
      looks = adopted === null ? looks + 1 : 0;
      if (adopted === null) {
        next = LOADING;
        clearTimeout(timer);
        timer = setTimeout(() => void read(readGeneration), 1000);
      }
      // The open screen shows words from before a sign-out, or not yet the saved ones. It starts anew.
      if (adopted === "changed" && sameSession(snapshot, next)) set(LOADING);
    }
    const was = snapshot;
    if (!keep) set(next);
    if (!attempts && was.status === "signedIn" && !(next.status === "signedIn" && next.uid === was.uid))
      tabs?.tell(was.uid);
    if (!!previous !== !!attempts) for (const listener of listeners) listener();
    if (failure === undefined) return;
    try {
      onError?.(failure);
    } catch {
      // A failing diagnostic must never change or block the session.
    }
  };

  return {
    reconnecting: () => attempts > 0,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refetch() {
      if (unsubscribe) void read(generation);
    },
    start() {
      if (!auth || unsubscribe) return;
      generation += 1;
      const startGeneration = generation;
      unsubscribe = auth.subscribe(() => {
        void read(startGeneration);
      });
      tabs = auth.endedChannel?.((id) => {
        if (snapshot.status !== "signedIn" || id !== snapshot.uid) return;
        // The server has told another tab. A failed check here must not bring this person back.
        clearTimeout(privacyTimer);
        privacyTimer = undefined;
        set(SIGNED_OUT);
        void read(startGeneration);
      });
      void read(startGeneration);
    },
    stop() {
      clearTimeout(timer);
      clearTimeout(privacyTimer);
      privacyTimer = undefined;
      generation += 1;
      unsubscribe?.();
      unsubscribe = null;
      tabs?.close();
      tabs = undefined;
    },
  };
}

const SessionStoreContext = createContext<InsforgeSessionStore | null>(null);

type InsforgeSessionProviderProps = {
  children: React.ReactNode;
  /** Called when a session lookup fails. Defaults to a short console warning. */
  onError?: (error: unknown) => void;
};

function warnLookupFailed(error: unknown) {
  // Name only: never the message, which could carry an email or a token.
  const name = error instanceof Error ? error.name : typeof error;
  // biome-ignore lint/suspicious/noConsole: the only place a failed session lookup is reported
  console.warn(`[insforge-session] session lookup failed (${name})`);
}

/** Provides the InsForge session to its children. Signed out when the InsForge env names are unset. */
export function InsforgeSessionProvider({
  children,
  onError = warnLookupFailed,
}: InsforgeSessionProviderProps) {
  // The store lives for the provider's lifetime, so it calls the latest onError through a ref.
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);
  const [store] = useState(() =>
    createInsforgeSessionStore(makeInsforgeSessionSource(), (error) => onErrorRef.current(error))
  );
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    store.refetch();
  }, [pathname, store]);
  const retrying = useSyncExternalStore(store.subscribe, store.reconnecting, () => false);
  return (
    <SessionStoreContext.Provider value={store}>
      {retrying && <output>Connecting again...</output>}
      {children}
    </SessionStoreContext.Provider>
  );
}

const getSignedOut = () => SIGNED_OUT;
const subscribeNever = () => () => {};

/** The InsForge session. Outside `InsforgeSessionProvider` it is signed out. */
export function useInsforgeSession(): InsforgeSession {
  const store = useContext(SessionStoreContext);
  return useSyncExternalStore(
    store ? store.subscribe : subscribeNever,
    store ? store.getSnapshot : getSignedOut,
    store ? store.getSnapshot : getSignedOut
  );
}
