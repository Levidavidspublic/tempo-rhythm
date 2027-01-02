"use client";
// Read aloud (contract P10): play / stop on an answer with the browser's own speechSynthesis.
// The voice follows the app language (en, he); an answer written mostly in Hebrew is read in Hebrew.
// "Read answers aloud" (Settings) reads each new chat answer by itself. The setting is kept on
// this device only. Check consent before any reading that could leave the device.
import { type Place, StopLink } from "@/components/flow/StopLink";
import { readStop } from "@/lib/ai/stops";
import { callKeys, why } from "../flow/AiKeys";
import { needsDeviceVoice } from "../../lib/ai/crisis";
import { registerSound, releaseSound } from "../../lib/parts/livevoice/output";
import { NoticeOwner, useVoiceCheck } from "../../lib/first-words-client";
import { Quiet } from "../look";
import { useNewLook } from "../look/mark";
import { Volume2, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lazy, Suspense, useCallback, useContext, useEffect, useId, useSyncExternalStore } from "react";
import { stopListening } from "@/lib/ear/listen";
import { dictation } from "@/lib/ear/on";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Switch } from "@/components/you/Controls";
import { en as enCopy, he as heCopy } from "@/lib/i18n-groups/universal-chat";

const liveVoice = process.env.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE === "1";
export const VoicePlayer = liveVoice ? lazy(() => import("../parts/livevoice/Player")) : null;

let live: typeof import("../../lib/parts/livevoice") | undefined;
export const liveLevel = () => live?.snapshot().id ? live.volume() : undefined;

export type SpeechLang = "en" | "he";

/** The parts of the Web Speech API this file uses, so tests can pass a fake. */
export type SpeechApi = {
  synth: {
    speak: (u: SpeechSynthesisUtterance) => void;
    cancel: () => void;
    getVoices?: () => SpeechSynthesisVoice[];
    addEventListener?: (name: "voiceschanged", listener: () => void) => void;
    removeEventListener?: (name: "voiceschanged", listener: () => void) => void;
  };
  Utterance: new (text: string) => SpeechSynthesisUtterance;
};

type ReadAloudKey =
  | "uc.readAloud"
  | "uc.stopReading"
  | "uc.readAloudSetting"
  | "uc.readAloudHint"
  | "uc.readAloudNone";

/** A read-aloud word in the given language. Hebrew has its own words; other keys follow the app. */
export function readAloudWord(key: ReadAloudKey, lang: SpeechLang): string {
  return lang === "he" ? heCopy[key] : enCopy[key];
}

/** The browser's speech API, or null when there is none (server, old browser, some webviews). */
export function speechApi(): SpeechApi | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    speechSynthesis?: SpeechApi["synth"];
    SpeechSynthesisUtterance?: SpeechApi["Utterance"];
  };
  if (!w.speechSynthesis || typeof w.SpeechSynthesisUtterance !== "function") return null;
  return { synth: w.speechSynthesis, Utterance: w.SpeechSynthesisUtterance };
}

const BCP47: Record<SpeechLang, string> = { en: "en-US", he: "he-IL" };

/** Hebrew when at least 30% of the letters are Hebrew; otherwise the app language. */
export function speechLang(text: string, appLang: SpeechLang): SpeechLang {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const hebrew = text.match(/[\u0590-\u05FF]/g)?.length ?? 0;
  if (letters > 0 && hebrew / letters >= 0.3) return "he";
  return appLang;
}

/** A voice for the language, if the device has one. Old devices name Hebrew "iw". */
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: SpeechLang
): SpeechSynthesisVoice | null {
  const codes = lang === "he" ? ["he", "iw"] : ["en"];
  const match = (v: SpeechSynthesisVoice) =>
    codes.some((code) => (v.lang ?? "").toLowerCase().startsWith(code));
  return voices.find((v) => match(v) && v.default) ?? voices.find(match) ?? null;
}

/** The text to say: no Markdown marks, single spaces. */
export function spokenText(text: string): string {
  return text
    .replace(/[*_`#>|~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// One answer plays at a time. `playingId` is the answer being read; `token` stops an old
// utterance's late end event from clearing a newer one.
let playingId: string | null = null;
let token = 0;
let audio: HTMLAudioElement | undefined;
export const currentClip = () => audio;
let voiceStatus: { id: string; label?: string; failure?: string; stop?: Place; unavailable?: boolean } | undefined;
function reportVoice(status: typeof voiceStatus) {
  voiceStatus = status;
  for (const listen of playListeners) listen();
}
const playListeners = new Set<() => void>();

function setPlaying(id: string | null) {
  // Nobody is heard and read to at the same time.
  if (id && dictation) stopListening();
  playingId = id;
  for (const listen of playListeners) listen();
}

function subscribePlaying(listen: () => void) {
  playListeners.add(listen);
  return () => {
    playListeners.delete(listen);
  };
}

/** The answer being read now, or null. */
export function currentlyReading(): string | null {
  return playingId;
}

/** Read one answer aloud. Stops whatever was playing first. Returns false when it cannot speak. */
export function speak(
  id: string,
  text: string,
  appLang: SpeechLang,
  api: SpeechApi | null = speechApi(),
  deep = false,
  localOnly = false,
  selected?: SpeechSynthesisVoice | null
): boolean {
  if (!api) return false;
  releaseSound();
  api.synth.cancel();
  const clean = spokenText(text);
  if (!clean) {
    setPlaying(null);
    return false;
  }
  const lang = selected ? appLang : speechLang(clean, appLang);
  const utterance = new api.Utterance(clean);
  if (deep) utterance.rate = 0.85;
  utterance.lang = BCP47[lang];
  const voices = api.synth.getVoices?.() ?? [];
  const candidates = localOnly ? voices.filter(v => v.localService) : voices;
  const voice = selected ?? pickVoice(candidates, lang) ?? (localOnly ? candidates[0] : null);
  if (localOnly && voices.length && !voice) return false;
  if (voice) utterance.voice = voice;
  const mine = ++token;
  const done = () => {
    if (mine === token) {
      releaseSound();
      setPlaying(null);
    }
  };
  utterance.onend = done;
  utterance.onerror = done;
  setPlaying(id);
  api.synth.speak(utterance);
  return true;
}

/** Stop reading. Safe to call when nothing plays or the browser has no speech. */
export function stopSpeaking(api: SpeechApi | null = speechApi()): void {
  token++;
  releaseSound();
  audio?.pause();
  audio = undefined;
  reportVoice(undefined);
  api?.synth.cancel();
  setPlaying(null);
}

type VoiceCheck = (() => Promise<boolean>) & { active?: () => boolean };

function localVoice(api: SpeechApi, lang: SpeechLang) {
  return pickVoice((api.synth.getVoices?.() ?? []).filter(v => v.localService === true), lang);
}

// Some browsers initially list only network voices. Never use an implicit default while waiting.
function waitForVoice(api: SpeechApi, lang: SpeechLang): Promise<SpeechSynthesisVoice | null> {
  return new Promise(resolve => {
    const finish = (voice: SpeechSynthesisVoice | null) => {
      clearTimeout(timer);
      api.synth.removeEventListener?.("voiceschanged", changed);
      resolve(voice);
    };
    const changed = () => {
      const voice = localVoice(api, lang);
      if (voice) finish(voice);
    };
    const timer = setTimeout(() => finish(localVoice(api, lang)), 400);
    api.synth.addEventListener?.("voiceschanged", changed);
  });
}

async function readFixed(id: string, text: string, check: VoiceCheck) {
  const api = speechApi();
  stopSpeaking(api);
  const mine = token;
  const current = () => {
    if (mine !== token) return false;
    if (check.active?.() !== false) return true;
    setPlaying(null);
    return false;
  };
  setPlaying(id);
  // A quoted reply or an appended English warning can be longer than the fixed Hebrew line.
  const lang = /[א-ת]/.test(text) && needsDeviceVoice(text.replace(/[a-z]+/gi, " ")) ? "he" : "en";
  const voice = api?.synth.getVoices && (localVoice(api, lang) ?? await waitForVoice(api, lang));
  if (!current()) return;
  if (!voice) {
    const allowed = await check();
    if (!current()) return;
    if (!allowed || !api || !voice) {
      setPlaying(null);
      reportVoice({ id, unavailable: true });
      return;
    }
  }
  speak(id, text, lang, api, false, true, voice);
}

/** Manual and automatic playback share one request. A stopped answer cannot play later. */
export async function playAnswer(id: string, text: string, lang: SpeechLang, check?: VoiceCheck, once = false) {
  const page = globalThis.location?.pathname;
  if (check) {
    const enabled = process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE === "1";
    if (enabled && needsDeviceVoice(text))
      return readFixed(id, text, check);
    const before = token;
    if (!await check() || before !== token || check.active?.() === false) return;
    if (page !== globalThis.location?.pathname) return;
  }
  stopSpeaking();
  const mine = token;
  setPlaying(id);
  try {
    const localOnly = needsDeviceVoice(text);
    if (liveVoice) {
      if (localOnly) return setPlaying(null);
      live ??= await import("../../lib/parts/livevoice");
      if (mine !== token) return;
      const current = () => check?.active?.() !== false && !document.hidden && location.pathname === page;
      if (!current() || !live.ordinary(text) || live.helpVisible()) return setPlaying(null);
      if (!once) {
        if (lang === "en" && live.canRead(text) && live.snapshot().status !== "loading") {
          await live.start();
          if (mine !== token) return;
          const words = text.split(/[\r\n]+/).map(spokenText).join("\n");
          if (current() && live.say(id, words, () => {
            if (mine === token) setPlaying(null);
          })) {
            return;
          }
        }
        setPlaying(null);
        return;
      }
      const api = speechApi();
      const language = speechLang(text, lang);
      const voice = api && (localVoice(api, language) ?? await waitForVoice(api, language));
      if (mine !== token) return;
      if (!current() || live.helpVisible()) return setPlaying(null);
      if (!api || !voice || !speak(id, text, language, api, false, true, voice)) {
        setPlaying(null);
        reportVoice({ id, unavailable: true });
      } else {
        const unwatch = live.watchPage(() => stopSpeaking());
        registerSound(() => {
          unwatch();
          if (currentlyReading() === id) api.synth.cancel();
        });
      }
      return;
    }
    const out = once || localOnly ? { tempo: "quick" } : await callKeys("voice", { text });
    if (mine !== token) return;
    if (out.tempo) {
      const deep = out.tempo === "deep";
      if (!speak(id, text, lang, speechApi(), deep, localOnly)) throw new Error();
      reportVoice({ id, label: deep ? "Tempo · Deep" : "Tempo · Quick" });
    } else if (typeof out.audio === "string") {
      const clip = new Audio("data:audio/wav;base64," + out.audio);
      audio = clip;
      clip.onended = () => { if (mine === token) setPlaying(null); };
      clip.onerror = () => {
        if (mine !== token) return;
        setPlaying(null);
        reportVoice({ id, failure: "This audio couldn’t play." });
      };
      await clip.play();
      if (mine === token) reportVoice({ id, label: "Google · " + out.model });
    } else {
      setPlaying(null);
      reportVoice({ id, stop: readStop(out.stop),
        failure: typeof out.message === "string" ? out.message : why(out.reason ?? out.code, String(out.model ?? "")) });
    }
  } catch {
    if (mine !== token) return;
    setPlaying(null);
    reportVoice({ id, failure: "The voice couldn’t play." });
  }
}

/** Auto-read: speak a new answer only when "Read answers aloud" is on. */
export function maybeAutoRead(
  on: boolean,
  id: string,
  text: string,
  appLang: SpeechLang,
  api: SpeechApi | null = speechApi()
): boolean {
  if (!on) return false;
  return speak(id, text, appLang, api);
}

// "Read answers aloud": kept in this browser only (a per-device convenience).
export const READ_ALOUD_KEY = "tempo-read-aloud";

type Store = Pick<Storage, "getItem" | "setItem">;

function browserStore(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Off unless it was turned on. Blocked storage reads as off. */
export function loadReadAloud(store: Store | null = browserStore()): boolean {
  try {
    return store?.getItem(READ_ALOUD_KEY) === "on";
  } catch {
    return false;
  }
}

const prefListeners = new Set<() => void>();
// The last value set on this page; null means "read it from storage".
let memoryPref: boolean | null = null;

/** Save the setting. Returns false when the browser blocks storage (the switch still works now). */
export function saveReadAloud(on: boolean, store: Store | null = browserStore()): boolean {
  let saved = false;
  try {
    store?.setItem(READ_ALOUD_KEY, on ? "on" : "off");
    saved = Boolean(store);
  } catch {
    saved = false;
  }
  memoryPref = on;
  for (const listen of prefListeners) listen();
  return saved;
}

function readPref(): boolean {
  return memoryPref ?? loadReadAloud();
}

function subscribePref(listen: () => void) {
  prefListeners.add(listen);
  const onStorage = (event: StorageEvent) => {
    if (event.key === READ_ALOUD_KEY) {
      memoryPref = null;
      listen();
    }
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    prefListeners.delete(listen);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

const noSubscribe = () => () => {};

/** True when this browser can speak. False on the server, so the first paint matches. */
export function useSpeechSupported(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => speechApi() !== null,
    () => false
  );
}

/** The "Read answers aloud" setting and a way to change it. */
export function useReadAloudPref(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribePref, readPref, () => false);
  const set = useCallback((next: boolean) => {
    saveReadAloud(next);
  }, []);
  return [on, set];
}

/** The language the reader uses for this app: the app language when it is en or he. */
export function useSpeechLang(): SpeechLang {
  const { lang } = useLocale();
  return (lang as string) === "he" ? "he" : "en";
}

export type ReadAloudButtonViewProps = {
  playing: boolean;
  lang: SpeechLang;
  onPlay: () => void;
  onStop: () => void;
};

/** The play / stop button itself. Its name says what pressing it does, in the app language. */
export function ReadAloudButtonView({ playing, lang, onPlay, onStop }: ReadAloudButtonViewProps) {
  const fresh = useNewLook();
  const name = readAloudWord(playing ? "uc.stopReading" : "uc.readAloud", lang);
  if (fresh) return <Quiet data-component="ReadAloudButton" data-playing={playing} aria-label={name}
    title={name} onClick={playing ? onStop : onPlay}>
    {playing ? <Square aria-hidden size={18} /> : <Volume2 aria-hidden size={20} />}{name}
  </Quiet>;
  return (
    <Button
      variant="ghost"
      type="button"
      className="tp-btn tp-btn--ghost tp-btn--sm"
      data-component="ReadAloudButton"
      data-playing={playing}
      aria-label={name}
      title={name}
      onClick={playing ? onStop : onPlay}
    >
      <span aria-hidden="true">{playing ? "■" : "▶"}</span> <span>{name}</span>
    </Button>
  );
}

/** Play / stop for one answer. Hidden when the browser has no speech support. */
export function ReadAloudButton({ id, text }: { id: string; text: string }) {
  const check = useVoiceCheck();
  const status = useSyncExternalStore(subscribePlaying, () => voiceStatus?.id === id ? voiceStatus : undefined, () => undefined);
  const lang = useSpeechLang();
  const playing = useSyncExternalStore(
    subscribePlaying,
    () => playingId === id,
    () => false
  );
  const owner = useContext(NoticeOwner);
  const supported = useSpeechSupported();
  const client = useSyncExternalStore(noSubscribe, () => true, () => false);
  useEffect(() => {
    if (!liveVoice || !owner) return;
    return () => { if (currentlyReading() === id) stopSpeaking(); };
  }, [id, owner]);
  if (!spokenText(text)) return null;
  if (VoicePlayer && needsDeviceVoice(text) && process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE !== "1") return null;
  if (VoicePlayer && !needsDeviceVoice(text)) return (
    <Suspense fallback={null}>
      <VoicePlayer id={id} text={text} playing={playing} hebrew={speechLang(text, lang) === "he"}
        onRead={() => void playAnswer(id, text, lang, check)}
        onDevice={supported ? () => void playAnswer(id, text, lang, check, true) : undefined}
        onStop={() => stopSpeaking()} />
      {status?.unavailable && <span role="alert">{readAloudWord("uc.readAloudNone", lang)}</span>}
      {status?.failure && <span role="alert">{status.failure}</span>}
    </Suspense>
  );
  if (!supported && !(client && owner)) return null;
  return (<>
    <ReadAloudButtonView
      playing={playing}
      lang={lang}
      onPlay={() => void playAnswer(id, text, lang, check)}
      onStop={() => stopSpeaking()}
    />
    {status?.label && <output>{status.label}</output>}
    {status?.unavailable && <span role="alert">{readAloudWord("uc.readAloudNone", lang)}</span>}
    {status?.failure && <span role="alert">{status.failure} <StopLink stop={status.stop} /> <Button type="button" onClick={async () => {
      await playAnswer(id, text, lang, check, true);
    }}>Use Tempo this time</Button></span>}
  </>);
}

/** Stops reading when the chat screen closes. */
export function useStopReadingOnLeave(): void {
  useEffect(() => () => stopSpeaking(), []);
}

export type ReadAloudSettingViewProps = {
  on: boolean;
  supported: boolean;
  lang: SpeechLang;
  onToggle: () => void;
};

/** Settings row: "Read answers aloud" with an On / Off switch. */
export function ReadAloudSettingView({ on, supported, lang, onToggle }: ReadAloudSettingViewProps) {
  const id = useId();
  return (
    <section className="tp-section" data-component="ReadAloudSetting" aria-labelledby={`${id}-t`}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--tp-space-3)",
        }}
      >
        <div style={{ minWidth: 0, flex: "1 1 200px" }}>
          <p id={`${id}-t`} className="tp-strong" style={{ margin: 0 }}>
            {readAloudWord("uc.readAloudSetting", lang)}
          </p>
          <p id={`${id}-d`} className="tp-small tp-muted" style={{ margin: 0 }}>
            {readAloudWord(supported ? "uc.readAloudHint" : "uc.readAloudNone", lang)}
          </p>
        </div>
        <Switch
          on={on && supported}
          onToggle={onToggle}
          labelledBy={`${id}-t`}
          describedBy={`${id}-d`}
          disabled={!supported}
        />
      </div>
    </section>
  );
}

/** The live Settings row. */
export function ReadAloudSetting() {
  const supported = useSpeechSupported();
  const lang = useSpeechLang();
  const [on, setOn] = useReadAloudPref();
  return (
    <ReadAloudSettingView
      on={on}
      supported={supported || liveVoice}
      lang={lang}
      onToggle={() => {
        if (on) stopSpeaking();
        setOn(!on);
      }}
    />
  );
}
