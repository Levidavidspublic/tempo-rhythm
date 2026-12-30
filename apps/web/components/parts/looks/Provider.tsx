import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { reason } from "@/lib/insforge/flow/contract";
import { defaults, deviceKey, deviceOf, readDevice, type Device, type Looks } from "@/lib/parts/looks/model";
import { accountStore, exampleStore } from "@/lib/parts/looks/store";
import { Opening, rememberPalette } from "./Opening";
import "./looks.css";

type Pair = { account: Looks; local: Device | null };
type State = {
  value: Looks;
  local: boolean;
  status: string;
  busy: boolean;
  retry?: () => void;
  undo?: () => void;
  edit: (patch: Partial<Looks>) => void;
  separate: (local: boolean) => void;
};
const Context = createContext<State | null>(null);
export const useLooks = () => useContext(Context);

export function attributes(v: Looks) {
  return {
    "data-looks": "",
    "data-warm": v.warmPaper,
    "data-contrast": v.highContrast,
    "data-spaced": v.extraSpacing,
    "data-speech-rate": v.speechRate,
  };
}

function message(error: unknown) {
  switch (reason(error)) {
    case "forbidden": case "approval": case "session": return "You need access to this account. Sign in again.";
    case "conflict": return "Your settings changed elsewhere. Load them before trying again.";
    default: return "We couldn’t check your settings. Try again when you’re connected.";
  }
}

function chime() {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = 523;
    gain.gain.value = 0.035;
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.16);
    tone.connect(gain).connect(audio.destination);
    tone.onended = () => void audio.close().catch(() => undefined);
    tone.start();
    tone.stop(audio.currentTime + 0.17);
  } catch {
    // Sound is optional. A blocked audio device must not undo the save.
  }
}

export default function Provider({ uid, mock, children }: {
  uid: string;
  mock: boolean;
  children: (value: Looks, attrs: ReturnType<typeof attributes>) => ReactNode;
}) {
  const [store] = useState(() => mock ? exampleStore() : accountStore);
  const [pair, setPair] = useState<Pair>();
  const [previous, remember] = useState<Pair>();
  const [status, say] = useState("");
  const [broken, setBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const load = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const account = await store.read();
      let local = null;
      try { if (!mock) local = readDevice(uid, localStorage); } catch { /* private browser */ }
      setPair({ account, local });
      setBroken(false);
      remember(undefined);
      say("");
    } catch (error) {
      say(message(error));
      setBroken(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [mock, store, uid]);

  useEffect(() => {
    void load();
    function sync(e: StorageEvent) {
      if (e.key === deviceKey(uid)) void load();
    }
    function resume() {
      if (document.visibilityState === "visible") void load();
    }
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [load, uid]);

  const palette = pair?.local?.theme ?? pair?.account.theme;
  useEffect(() => {
    if (!mock && palette && !busy) rememberPalette(palette);
  }, [mock, palette, busy]);

  if (!pair && !broken) return <Opening />;
  const current = pair ?? { account: defaults, local: null };
  const value = { ...current.account, ...current.local };

  async function save(next: Pair, undo = false) {
    if (pending.current || broken) return;
    pending.current = true;
    setBusy(true);
    say("Saving…");
    setPair(next);
    const localChange = next.local !== current.local;
    try {
      if (localChange) {
        if (!mock) {
          if (next.local) localStorage.setItem(deviceKey(uid), JSON.stringify(next.local));
          else localStorage.removeItem(deviceKey(uid));
        }
      } else {
        await store.save(current.account, next.account);
      }
      remember(undo ? undefined : current);
      say(undo ? "Change undone." : mock ? "Changed for practice." :
        next.local && localChange ? "Saved on this device." : localChange ? "Using account settings." : "Saved to your account.");
      if ((next.local ?? next.account).saveSound) chime();
    } catch (error) {
      setPair(current);
      say(localChange ? "This browser couldn’t save the change. Check device storage." : message(error));
      setBroken(!localChange);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  return (
    <Context.Provider value={{
      value, status, busy, local: !!current.local,
      retry: broken ? load : undefined,
      undo: previous ? () => void save(previous, true) : undefined,
      separate: local => void save({ ...current, local: local ? deviceOf(value) : null }),
      edit(patch) {
        const coach = "dial" in patch || "replyLength" in patch || "questionLimit" in patch;
        void save(current.local && !coach
          ? { ...current, local: deviceOf({ ...value, ...patch }) }
          : { ...current, account: { ...current.account, ...patch } });
      },
    }}>
      {children(value, attributes(value))}
    </Context.Provider>
  );
}
