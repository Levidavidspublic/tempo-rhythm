import { Button, Field, Select } from "../ui";
import { BackgroundSetting } from "./Look";
import { Moon, Sun, Volume2, VolumeX } from "lucide-react";
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SoundOwner } from "./SoundOwner";
import { useTheme } from "@/components/providers/ThemeProvider";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { ReachSettings } from "@/lib/reach/types";

const listeners = new Set<() => void>();
function subscribe(update: () => void) {
  listeners.add(update);
  return () => { listeners.delete(update); };
}
function notify() {
  for (const listener of listeners) listener();
}
const memory = new Map<string, string>();
function read(key: string) {
  try {
    return memory.get(key) ?? localStorage.getItem(key);
  } catch {
    return memory.get(key);
  }
}
function save(key: string, s: string) {
  memory.set(key, s);
  try {
    localStorage.setItem(key, s);
  } catch {
    /* Current session only. */
  }
  notify();
}
function volume(prefix: string) {
  const v = read(prefix + "volume");
  return v == null
    ? matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 22
    : Math.max(0, Math.min(100, Number(v) || 0));
}
export function audible(settings: Pick<ReachSettings,"timezone"|"pausedUntil"|"quietFrom"|"quietTo"> | null, mock: boolean, at = Date.now()) {
  if (mock) return true;
  if (!settings?.timezone || (settings.pausedUntil ?? 0) > at)
    return false;
  const now = new Intl.DateTimeFormat("en-GB", {
    timeZone: settings.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at));
  const { quietFrom: a, quietTo: b } = settings;
  return a < b ? now < a || now >= b : now >= b && now < a;
}
function useSounds(mock: boolean, prefix: string) {
  useEffect(() => {
    // A signed-in session starts silent. Resolve the person's quiet interval
    // on demand, never as a side effect of restoring a workspace or draft.
    let prefs: ReachSettings | null = null;
    let expires = 0;
    function ready() {
      if (mock) return true;
      if (Date.now() >= expires) {
        expires = Date.now() + 60000;
        prefs = null;
        void callFlow<{settings:ReachSettings}>("reach","settings").then(
          data => { prefs = data.settings; },
          () => { prefs = null; }
        );
      }
      return audible(prefs, false);
    }
    let context: AudioContext | undefined, voice: OscillatorNode | undefined;
    const stop = () => {
      voice?.stop();
      voice = undefined;
    };
    function play(e: MouseEvent) {
      const button =
        e.target instanceof Element ? e.target.closest("button") : null;
      if (
        !button ||
        !e.isTrusted ||
        document.hidden ||
        document.documentElement.dataset.look !== "glass"
      )
        return;
      if (
        !button.matches(
          ".dock button,.rail nav button,.print-controls button,.today-check button,.palette-list button,.focus-orb + .line button",
        )
      )
        return;
      stop();
      if (
        !volume(prefix) ||
        !window.AudioContext ||
        document.querySelector('[role=alert],a[href^="tel:"]') ||
        !ready()
      )
        return;
      context ??= new AudioContext();
      const a = context;
      if (a.state === "suspended") void a.resume();
      const t = a.currentTime,
        o = a.createOscillator(),
        gain = a.createGain();
      const string = button.matches(
        ".today-check button,.print-controls button",
      );
      const drop = button.closest("nav");
      o.type = string ? "triangle" : "sine";
      const d = string ? 0.42 : drop ? 0.16 : 0.08;
      o.frequency.setValueAtTime(string ? 440 : drop ? 420 : 920, t);
      if (!string)
        o.frequency.exponentialRampToValueAtTime(
          drop ? 1080 : 520,
          t + d * 0.7,
        );
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume(prefix) * 0.0008, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.00001, t + d);
      o.connect(gain).connect(a.destination);
      o.start();
      o.stop(t + d);
      voice = o;
      o.onended = () => {
        if (voice === o) voice = undefined;
      };
    }
    const emergency = new MutationObserver(() => {
      if (voice && document.querySelector('section[role=alert],a[href^="tel:"]')) stop();
    });
    emergency.observe(document.body, {subtree:true, childList:true});
    document.addEventListener("click", play);
    document.addEventListener("visibilitychange", stop);
    return () => {
      emergency.disconnect();
      document.removeEventListener("click", play);
      document.removeEventListener("visibilitychange", stop);
      stop();
      void context?.close();
    };
  }, [mock, prefix]);
}
type Choice = "system" | "light" | "dark";
let override: Choice | undefined;
export function usePrintTheme(theme?: string | null) {
  const chosen = useSyncExternalStore(
    subscribe,
    () => override,
    () => undefined,
  );
  const [initial, setInitial] = useState(theme);
  useEffect(() => {
    if (theme !== initial) {
      override = undefined;
      setInitial(theme);
      notify();
    }
  }, [theme, initial]);
  return chosen ?? theme;
}
function useSwitch() {
  const { setTheme } = useTheme();
  return (next: Choice) => {
    const apply = () => {
      override = next;
      setTheme(next);
      notify();
    };
    if (
      document.startViewTransition &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      !document.querySelector(".tf[data-still=true],[role=alert]")
    )
      document.startViewTransition(apply);
    else apply();
  };
}
export function Controls({ mock }: { mock: boolean }) {
  const prefix = useContext(SoundOwner);
  useSounds(mock, prefix);
  const level = useSyncExternalStore(subscribe, () => volume(prefix), () => 0);
  const choose = useSwitch();
  const [dark, setDark] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current?.closest(".tf");
    if (!root) return;
    function sync() {
      setDark(root?.getAttribute("data-zen-theme") === "dark");
    }
    sync();
    const watch = new MutationObserver(sync);
    watch.observe(root, {
      attributes: true,
      attributeFilter: ["data-zen-theme"],
    });
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={ref} className="print-controls">
      <Button className="quiet-button"
        type="button"
        aria-label="Sound"
        aria-pressed={level > 0}
        onClick={() => {
          if (level) save(prefix + "last", String(level));
          save(
            prefix + "volume",
            level ? "0" : read(prefix + "last") || "22",
          );
        }}
      >
        {level ? <Volume2 /> : <VolumeX />}
      </Button>
      <Button className="quiet-button"
        type="button"
        aria-label="Night"
        aria-pressed={dark}
        onClick={() => choose(dark ? "light" : "dark")}
      >
        {dark ? <Sun /> : <Moon />}
      </Button>
    </div>
  );
}
export function PrintSettings() {
  const prefix = useContext(SoundOwner);
  const choose = useSwitch();
  const { theme } = useTheme();
  const level = useSyncExternalStore(subscribe, () => volume(prefix), () => 0);
  return (
    <div className="print-settings">
      <Select
        label="Appearance"
        items={{ system: "Follow my device", light: "Day", dark: "Night" }}
        value={theme}
        onChange={(e) => choose(e.target.value as Choice)}
      />
      <Field
        label={`Sound volume ${level}%`}
        type="range"
        min="0"
        max="100"
        value={level}
        onChange={(e) => save(prefix + "volume", e.target.value)}
      />
      <BackgroundSetting />
    </div>
  );
}
