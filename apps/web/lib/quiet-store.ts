import { useMemo, useSyncExternalStore } from "react";
import { callFlow } from "./insforge/flow/operations";
import { initial, validSettings, type Settings } from "./quiet";
import type { Backend } from "./insforge/flow/contract";

function store(uid: string, mock: boolean) {
  const listeners = new Set<() => void>();
  let state = { settings: initial, ready: mock, error: false };
  function publish(settings: Settings, error = false) {
    if (settings.version < state.settings.version) return;
    state = { settings, error, ready: !error };
    for (const f of listeners) f();
  }
  async function refresh() {
    if (mock) return;
    try {
      const next = await callFlow<Settings>("reach", "quiet_read", {
        owner: uid,
      });
      if (!validSettings(next)) throw Error("Unavailable");
      publish(next);
    } catch {
      publish(state.settings, true);
    }
  }
  return {
    get: () => state,
    refresh,
    subscribe(f: () => void) {
      listeners.add(f);
      if (listeners.size === 1) {
        void refresh();
        window.addEventListener("online", refresh);
        window.addEventListener("focus", refresh);
      }
      return () => {
        listeners.delete(f);
        if (!listeners.size) {
          window.removeEventListener("online", refresh);
          window.removeEventListener("focus", refresh);
        }
      };
    },
    async save(settings: Settings) {
      if (settings.version !== state.settings.version) throw Error("Changed");
      publish(
        mock
          ? { ...settings, version: settings.version + 1 }
          : await callFlow<Settings>("reach", "quiet_save", {
              owner: uid,
              settings,
            }),
      );
    },
  };
}
// Practice lives only for this client. No account data is put in browser storage.
const clients = new WeakMap<Backend, Map<string, ReturnType<typeof store>>>();
export function useQuiet({
  client,
  uid,
  mock,
}: {
  client: Backend;
  uid: string;
  mock: boolean;
}) {
  const current = useMemo(() => {
    // A standalone view can have a journal without a workspace client.
    if (!client) return store(uid, mock);
    const owners =
      clients.get(client) ?? new Map<string, ReturnType<typeof store>>();
    clients.set(client, owners);
    const key = String(mock) + uid;
    const owner = owners.get(key) ?? store(uid, mock);
    owners.set(key, owner);
    return owner;
  }, [client, uid, mock]);
  const state = useSyncExternalStore(
    current.subscribe,
    current.get,
    current.get,
  );
  return { ...state, save: current.save, refresh: current.refresh };
}
