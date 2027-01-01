"use client";
import { Suspense, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Minus, Volume2, VolumeX, X } from "lucide-react";
import { AnswerText, Help, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { VoicePlayer, liveLevel, currentClip, currentlyReading, playAnswer, speechApi, stopSpeaking } from "@/components/chat/ReadAloudButton";
import { WritingArea } from "@/components/coach-crisis/WritingField";
import { DeviceDictation } from "@/components/coach/voice/DeviceDictation";
import type { Screen } from "@/components/flow/routes";
import { NoticeOwner, useVoiceCheck } from "@/lib/first-words-client";
import { callKeys } from "@/components/flow/AiKeys";
import { needsDeviceVoice } from "@/lib/ai/crisis";
import { saysMedicine } from "@/lib/ai/dose";
import { askCoach, type Turn } from "@/lib/parts/guide/ask";
import { copy } from "@/lib/parts/guide/copy";
import { fixedAnswer, helpOnPage, standsAlone } from "@/lib/parts/guide/help";
import { asksWhatItIs, honest, type Lang } from "@/lib/parts/guide/honest";
import { levelAt, loudness, mouthOf } from "@/lib/parts/guide/lips";
import { loadRecordings, moment, play, playing, playRecording, recordingOf, recordingPlayer, stopPlaying } from "@/lib/parts/guide/player";
import { type Box, choose, type Spot } from "@/lib/parts/guide/place";
import { letTalk, show, size, talks, watch } from "@/lib/parts/guide/shown";
import { type Tour, tours } from "@/lib/parts/guide/tours";
import { type Aim, Figure, type Mood } from "./Figure";
import { useTour } from "./useTour";
import "./guide.css";

export type GuideProps = { uid: string; lang: Lang; still: boolean; go: (screen: Screen) => void };
const MINE = "guide:";
const LIMIT = 4000;
const small = { width: 104, height: 128 };

const pressable = "button,a[href],input,textarea,select,summary,label,[role=button],[role=tab],[role=switch],[role=checkbox],[role=option],[contenteditable=true],[tabindex='0']";

function useStill(asked: boolean) {
  const system = useSyncExternalStore((tell) => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", tell);
    return () => media.removeEventListener("change", tell);
  }, () => matchMedia("(prefers-reduced-motion: reduce)").matches, () => true);
  return asked || system;
}

/** What is heard now: his own sentence, or the app's Read aloud. */
const heardNow = () => playing()?.id ?? currentlyReading();
function silence() {
  stopPlaying();
  stopSpeaking();
}

/** True while help numbers or medicine lines stand on the page. A voice that was already talking stops. */
function useHelpBeside(hush: () => void) {
  const [beside, set] = useState(false);
  useEffect(() => {
    let before: string | null = null, was = false, frame = 0;
    let page = location.pathname;
    const look = () => {
      frame = 0;
      // Tavi stays mounted across screen changes, including browser history.
      if (page !== location.pathname) {
        page = location.pathname;
        hush();
      }
      const now = helpOnPage();
      const reading = currentlyReading();
      if (now) stopPlaying();
      if (now && !was && reading && (reading === before || reading.startsWith(MINE))) stopSpeaking();
      before = reading;
      was = now;
      set(now);
    };
    const soon = () => { frame ||= requestAnimationFrame(look); };
    const hide = () => { if (document.hidden) hush(); };
    const typing = (event: Event) => {
      const field = event.target;
      if (field instanceof HTMLTextAreaElement && (field.value.length > LIMIT || saysMedicine(field.value))) hush();
    };
    look();
    const observer = new MutationObserver(soon);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "style", "class"] });
    const timer = window.setInterval(look, 400);
    window.addEventListener("pagehide", hush);
    document.addEventListener("visibilitychange", hide);
    document.addEventListener("input", typing, true);
    return () => {
      window.removeEventListener("pagehide", hush);
      document.removeEventListener("visibilitychange", hide);
      document.removeEventListener("input", typing, true);
      observer.disconnect();
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
    };
  }, [hush]);
  return beside;
}

/** The open window of the page, if there is one. Only what is inside it can be pressed. */
const openDialog = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"], dialog[open]')].filter((el) => el.getClientRects().length).at(-1);

function usePlace(on: boolean, rtl: boolean) {
  const [spot, put] = useState<Spot | null>(null);
  const last = useRef<Spot | null>(null);
  useEffect(() => {
    if (!on) return;
    const boxes = (selector: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => !el.closest("[data-guide]")).map((el) => el.getBoundingClientRect() as Box)
      .filter((b) => b.right > b.left && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth);
    function look() {
      if (document.hidden) return;
      const main = document.querySelector(".tf main")?.getBoundingClientRect();
      const bar = document.querySelector(".tf .dock")?.getBoundingClientRect();
      const top = document.querySelector(".tf .topbar")?.getBoundingClientRect();
      const area = {
        left: Math.max(6, main?.left ?? 0), right: Math.min(innerWidth - 6, main?.right ?? innerWidth),
        top: Math.max(6, top?.bottom ?? 0), bottom: (bar?.height ? bar.top : Math.min(innerHeight, visualViewport?.height ?? innerHeight)) - 6,
      };
      const next = openDialog() ? null : choose(area, small, boxes(pressable), boxes(".content :is(p,h1,h2,h3,li,output,small,dt,dd)"), rtl, last.current);
      if (next?.left === last.current?.left && next?.top === last.current?.top && next?.scale === last.current?.scale) return;
      last.current = next;
      put(next);
    }
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; look(); }); };
    look();
    const timer = window.setInterval(look, 350);
    window.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", soon);
    };
  }, [on, rtl]);
  return on ? spot : null;
}

export default function Guide(props: GuideProps) {
  return <NoticeOwner.Provider value={props.uid}><Living {...props} /></NoticeOwner.Provider>;
}

function Living({ uid, lang, still: asked, go }: GuideProps) {
  const words = copy[lang];
  const still = useStill(asked);
  const check = useVoiceCheck();
  const shown = useSyncExternalStore(watch, size, () => "small" as const);

  const [panel, turn] = useState<"hello" | "ask" | "tours">("hello");
  const [text, write] = useState("");
  const [answer, setAnswer] = useState("");
  const [problem, tell] = useState<{ say: string; coach?: true } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mood, feel] = useState<Mood>("glad");
  const [focused, focus] = useState(false);
  const [voiceless, setVoiceless] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const turns = useRef<Turn[]>([]);
  const chat = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const spoken = useRef({ id: "", text: "", from: 0 });
  const sound = useRef<{ clip?: HTMLAudioElement; levels: number[] | null }>({ levels: null });
  const aim = useRef<Aim>({});
  const gate = useHelpGate();
  const worried = gate.read(text, turns.current.filter((t) => t.role === "user").map((t) => t.content));


  const saying = useRef(0);
  /** The voice of a person's own key for one answer. It is paid once and can be heard again. */
  const keyed = useRef({ text: "", address: "" });
  const hush = useCallback(() => {
    saying.current++;
    stopPlaying();
    if (currentlyReading()?.startsWith(MINE)) stopSpeaking();
  }, []);
  const beside = useHelpBeside(hush);
  const alone = !!worried || (!!answer && standsAlone(answer));
  const away = beside || alone;
  const tour = useTour(aim, hush);
  // His voice never goes on beside help or a medicine line, nor after he was sent away.
  useEffect(() => { if (away) hush(); }, [away, hush]);
  const stopTour = tour.stop;
  useEffect(() => { if (away) stopTour(); }, [away, stopTour]);
  useEffect(() => () => {
    request.current?.abort();
    hush();
  }, [hush]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      // Somebody pressed Read aloud elsewhere. Only one voice at a time.
      if (playing() && currentlyReading()) stopPlaying();
      setReading(heardNow());
    }, 120);
    return () => window.clearInterval(timer);
  }, []);
  // A mood is a moment, not a state to live in.
  useEffect(() => {
    if (mood !== "glad" && mood !== "proud") return;
    const timer = window.setTimeout(() => feel("calm"), mood === "proud" ? 5200 : 3200);
    return () => window.clearTimeout(timer);
  }, [mood]);
  const { at: tourAt, finished } = tour;
  useEffect(() => { if (tourAt > 0) feel("glad"); }, [tourAt]);
  useEffect(() => { if (finished) feel("proud"); }, [finished]);

  // An answer starts at its first word, also where the card is taller than the phone.
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => { if (answer || alone) slot.current?.scrollTo(0, 0); }, [answer, alone]);

  const mouth = useCallback(() => {
    const own = playing();
    if (own) {
      const { time, paused } = moment();
      const words = mouthOf(own.text, time);
      return { level: paused ? 0 : own.mouth ? levelAt(own.mouth, time) : words.level, shape: words.shape };
    }
    const id = currentlyReading();
    if (!id) return { level: 0, shape: "aa" as const };
    const level = liveLevel();
    if (level !== undefined) return { level, shape: "aa" as const };
    const mine = spoken.current.id === id ? spoken.current.text : "";
    const clip = currentClip();
    if (clip) {
      if (sound.current.clip !== clip) sound.current = { clip, levels: loudness(clip.src) };
      const shape = mouthOf(mine, clip.currentTime);
      if (clip.paused) return { level: 0, shape: shape.shape };
      return sound.current.levels ? { level: levelAt(sound.current.levels, clip.currentTime), shape: shape.shape } : shape;
    }
    if (!speechApi() || !window.speechSynthesis.speaking) {
      if (spoken.current.id !== id) spoken.current = { id, text: "", from: 0 };
      spoken.current.from = 0;
      return { level: 0, shape: "aa" as const };
    }
    if (spoken.current.id !== id) spoken.current = { id, text: "", from: 0 };
    spoken.current.from ||= performance.now();
    return mouthOf(spoken.current.text, (performance.now() - spoken.current.from) / 1000);
  }, []);

  const first = () => {
    if (!playing()) return;
    if (moment().time > 0) return void performance.mark("guide:first-sound");
    requestAnimationFrame(first);
  };
  /** A recorded sentence, or an answer that his person's own key has spoken already. Called inside the tap. */
  async function say(id: string, sentence: string) {
    hush();
    setVoiceless(false);
    performance.clearMarks("guide:first-sound");
    const recording = recordingOf(sentence);
    const ok = recording ? playRecording(MINE + id, sentence, recording)
      : play(MINE + id, sentence, keyed.current.address, loudness(keyed.current.address));
    setReading(heardNow());
    if (await ok) first();
  }
  /** A downloaded voice can answer the tap on Ask and listen. No automatic device voice. */
  async function sayWithKey(id: string, sentence: string) {
    if (needsDeviceVoice(sentence)) return;
    if (VoicePlayer) {
      if (talk && lang === "en") await read(id, sentence, false);
      return;
    }
    const mine = ++saying.current;
    if (!await check() || mine !== saying.current) return;
    const out = await callKeys("voice", { text: sentence }).catch(() => null);
    if (mine !== saying.current || typeof out?.audio !== "string") return;
    keyed.current = { text: sentence, address: "data:audio/wav;base64," + out.audio };
    await say(id, sentence);
  }
  /** The device's own voice. Only its button calls this, and only for this sentence. */
  async function sayWithDevice(id: string, sentence: string) {
    await read(id, sentence, true);
  }
  async function read(id: string, sentence: string, device: boolean) {
    hush();
    setVoiceless(false);
    spoken.current = { id: MINE + id, text: sentence, from: 0 };
    const mine = saying.current;
    const page = location.pathname;
    const current = () => mine === saying.current && page === location.pathname && !document.hidden && !helpOnPage();
    const allowed = Object.assign(async () => await check() && current(), { active: current });
    await playAnswer(MINE + id, sentence, lang, allowed, device);
    if (!device || !current()) return;
    const started = performance.now();
    const listen = () => {
      if (!current()) return;
      const clip = currentClip();
      if (currentlyReading() !== MINE + id) {
        if (!heard) setVoiceless(true);
        return;
      }
      if (clip ? clip.currentTime > 0 : window.speechSynthesis?.speaking) {
        heard = true;
        return;
      }
      if (performance.now() - started > 4000) {
        stopSpeaking();
        return setVoiceless(true);
      }
      requestAnimationFrame(listen);
    };
    let heard = false;
    listen();
  }

  // HE TALKS WHILE HE SHOWS. The tap on a tour was the yes to sound.
  const talk = useSyncExternalStore(watch, () => talks(uid), () => true);
  const stepNow = tour.tour && (finished ? words.done : tour.lost ? words.lost : tour.tour.steps[tourAt].say[lang]);
  const stepKey = tour.tour ? [tour.tour.id, tourAt, finished, tour.lost].join(" ") : "";
  /** The step whose sentence was begun. Each is begun once, and none after its step is over. */
  const begun = useRef("");
  useEffect(() => {
    if (begun.current !== stepKey) hush();
    if (!stepKey) begun.current = "";
  }, [stepKey, hush]);
  const shows = finished || tour.lost || !!tour.ring;
  // biome-ignore lint/correctness/useExhaustiveDependencies: say() is the same work in every drawing; `reading` tells that another voice has ended.
  useEffect(() => {
    if (!stepKey || !stepNow || !shows || !talk || away || begun.current === stepKey) return;
    // Nothing starts by itself without a recording, nor while the app reads an answer aloud.
    if (!recordingOf(stepNow) || currentlyReading()) return;
    begun.current = stepKey;
    void say("step", stepNow);
  }, [stepKey, stepNow, shows, talk, away, reading]);
  function switchSound() {
    letTalk(uid, !talk);
    hush();
    setReading(null);
    // Inside this tap, so that a phone lets it sound.
    if (!talk && stepNow && recordingOf(stepNow)) {
      begun.current = stepKey;
      void say("step", stepNow);
    }
  }

  async function ask() {
    const question = text.trim();
    const page = location.pathname;
    if (!question || busy || worried || text.length > LIMIT) return;
    performance.clearMarks("guide:words-done");
    performance.mark("guide:words-done");
    hush();
    const turn = saying.current;
    const stillHere = () => turn === saying.current && page === location.pathname && !document.hidden && !helpOnPage();
    tell(null);
    setAnswer("");
    const own = fixedAnswer(question, turns.current.filter((t) => t.role === "user").map((t) => t.content))
      ?? (asksWhatItIs(question) ? copy[/[א-ת]/.test(question) ? "he" : lang].truth : null);
    let reply = own;
    if (!reply) {
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      feel("thinking");
      try {
        const out = await askCoach(question, turns.current, chat.current, controller.signal);
        if (controller.signal.aborted) return;
        if ("problem" in out) {
          feel("calm");
          const problem = out.problem === "notice" ? { say: words.notice, coach: true as const } : { say: out.say ?? words.failed };
          tell(problem);
          if (stillHere() && recordingOf(problem.say)) await say("problem", problem.say);
          return;
        }
        chat.current = out.chat;
        reply = honest(out.text, lang);
      } catch {
        return feel("calm");
      } finally {
        if (request.current === controller) {
          request.current = null;
          setBusy(false);
        }
      }
    }
    turns.current = [...turns.current, { role: "user" as const, content: question }, { role: "assistant" as const, content: reply }].slice(-20);
    write("");
    gate.reset();
    setAnswer(reply);
    if (!stillHere() || standsAlone(reply)) return feel("calm");
    feel("glad");
    if (recordingOf(reply)) await say("answer", reply);
    else await sayWithKey("answer", reply);
  }

  function leave(next: "small" | "gone") {
    request.current?.abort();
    hush();
    tour.stop();
    show(next);
  }

  const large = shown === "large" || tour.on;
  const talking = !!reading;
  const face: Mood = tour.on ? (mood === "proud" || mood === "glad" ? mood : "calm") : busy ? "thinking" : focused && !talking ? "listening" : mood;
  useEffect(() => {
    if (!large) return;
    const controller = new AbortController();
    void loadRecordings(controller.signal);
    return () => controller.abort();
  }, [large]);
  const spot = usePlace(!large && !away, lang === "he");

  // One holder that moves between the corner, his own column and an open window, so the figure is never loaded twice.
  const [holder] = useState(() => {
    const el = document.createElement("div");
    el.className = "tavi-holder";
    el.setAttribute("data-guide", "");
    return el;
  });
  const corner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const settle = () => {
      const dialog = tour.on ? openDialog() : undefined;
      const home = large ? dialog ?? slot.current : corner.current;
      holder.toggleAttribute("data-in-window", !!dialog);
      if (home && holder.parentElement !== home) {
        if (dialog) home.prepend(holder);
        else home.append(holder);
      }
      // The window hid everything beside it from screen readers, his buttons as well. Now he stands inside.
      if (dialog) for (const el of holder.querySelectorAll("[data-aria-hidden]")) el.removeAttribute("aria-hidden");
    };
    settle();
    if (!tour.on) return;
    const timer = window.setInterval(settle, 150);
    return () => window.clearInterval(timer);
  }, [large, tour.on, holder]);
  useEffect(() => () => holder.remove(), [holder]);

  const figure = <Figure mood={face} still={still} large={large && !tour.on} speaking={talking} mouth={mouth} aim={aim} />;
  const stop = () => { saying.current++; silence(); setReading(null); };
  const stopVoice = talking && <button type="button" className="tavi-main" onClick={stop}>{words.stop}</button>;
  const marked = (sentence: string) => VoicePlayer && playing()?.text === sentence ? <mark>{sentence}</mark> : sentence;
  const hear = (id: string, sentence: string) => {
    const device = <button type="button" onClick={() => void sayWithDevice(id, sentence)}>{words.device}</button>;
    if (recordingOf(sentence) || keyed.current.text === sentence) {
      if (!talking) return <button type="button" onClick={() => void say(id, sentence)}>{words.hear}</button>;
      if (!VoicePlayer || playing()?.id !== MINE + id) return stopVoice;
      return <Suspense key={sentence} fallback={stopVoice}><VoicePlayer id={MINE + id} recording={recordingPlayer()} text={sentence} onStop={stop} /></Suspense>;
    }
    if (!VoicePlayer) return stopVoice || device;
    return <Suspense fallback={stopVoice}><VoicePlayer id={MINE + id} text={sentence} playing={reading === MINE + id}
      hebrew={lang === "he"} onRead={() => void read(id, sentence, false)} deviceButton={device} onStop={stop} /></Suspense>;
  };
  const begin = (one: Tour) => {
    tell(null);
    setAnswer("");
    hush();
    tour.start(one);
    // The first sentence starts inside the tap. A phone that let this one sound lets the next ones sound as well.
    const sentence = one.steps[0].say[lang];
    if (talk && recordingOf(sentence)) {
      begun.current = [one.id, 0, false, false].join(" ");
      void say("step", sentence);
    }
  };

  let card: ReactNode;
  if (tour.on) {
    const sentence = stepNow ?? "";
    // A recorded sentence has the one sound button. Any other is text, with the device's voice behind its own button.
    const voice = recordingOf(sentence) ? (
      <button type="button" className="tavi-sound" aria-label={words.sound} title={words.sound} aria-pressed={talk} onClick={switchSound}>
        {talk ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
      </button>
    ) : hear("step", sentence);
    card = (
      <div className="tavi-card" data-tour={tour.tour!.id}>
        {!finished && <small>{tour.tour!.name[lang]} · {words.step(tour.at + 1, tour.tour!.steps.length)}</small>}
        <p className="tavi-says" aria-live="polite">{marked(sentence)}</p>
        {VoicePlayer && playing()?.id === MINE + "step" && hear("step", sentence)}
        {voiceless && <small>{words.quiet}</small>}
        <div className="tavi-row">
          {finished ? <>
            <button type="button" className="tavi-main" onClick={() => { tour.stop(); show("small"); }}>{words.close}</button>
            <button type="button" onClick={() => { tour.stop(); show("large"); turn("tours"); }}>{words.more}</button>
            {voice}
          </> : tour.lost ? <>
            <button type="button" className="tavi-main" onClick={tour.again}>{words.again}</button>
            <button type="button" onClick={tour.stop}>{words.end}</button>
            {voice}
          </> : <>
            <button type="button" disabled={tour.at === 0} onClick={tour.back}>{words.back}</button>
            <button type="button" onClick={tour.skip}>{words.skip}</button>
            <button type="button" onClick={tour.stop}>{words.end}</button>
            {voice}
          </>}
        </div>
      </div>
    );
  } else if (large) {
    card = alone ? (
      <div className="tavi-alone">
        {worried ? <Help hint={worried.hint} close={worried.hint ? () => gate.close(worried) : undefined} /> : <>
          <p dir="auto"><AnswerText text={answer} /></p>
          <ReplyHelp text={answer} />
        </>}
        {worried
          ? <label>{words.field}<WritingArea dir="auto" rows={3} value={text} onChange={(e) => write(e.target.value)} /></label>
          : <button type="button" onClick={() => setAnswer("")}>{words.close}</button>}
      </div>
    ) : (
      <div className="tavi-card">
        <strong className="tavi-name">Tavi</strong>
        <small>{words.who}</small>
        {answer
          ? <div className="tavi-says" aria-live="polite"><p dir="auto">{marked(answer)}</p></div>
          : <p className="tavi-says">{busy ? words.think : marked(words.hello)}</p>}
        {voiceless && <small>{words.quiet}</small>}
        <div className="tavi-row">{!busy && hear(answer ? "answer" : "hello", answer || words.hello)}</div>
        <div className="tavi-row">
          <button type="button" aria-expanded={panel === "tours"} onClick={() => turn(panel === "tours" ? "hello" : "tours")}>{words.how}</button>
          <button type="button" aria-expanded={panel === "ask"} onClick={() => turn(panel === "ask" ? "hello" : "ask")}>{words.ask}</button>
        </div>
        {panel === "tours" && <ul className="tavi-tours">
          {tours.map((one) => <li key={one.id}><button type="button" onClick={() => begin(one)}>{one.name[lang]}</button></li>)}
        </ul>}
        {panel === "ask" && <form className="tavi-ask" onSubmit={(event) => { event.preventDefault(); void ask(); }}>
          <label>{words.field}
            <WritingArea dir="auto" rows={2} value={text} readOnly={busy} onFocus={() => focus(true)} onBlur={() => focus(false)}
              onChange={(event) => write(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                void ask();
              }} />
          </label>
          {text.length > LIMIT && <div className="tavi-row"><small>{marked(words.limit)}</small>{hear("limit", words.limit)}</div>}
          <div className="tavi-row">
            <button type="submit" className="tavi-main" disabled={busy || !text.trim() || text.length > LIMIT}>{words.send}</button>
          </div>
          <div onClickCapture={() => feel("listening")}><DeviceDictation draft={text} append={(said) => { write(said); feel("calm"); }} /></div>
        </form>}
        {problem && <div className="tavi-row"><output>{marked(problem.say)}</output>{hear("problem", problem.say)}{problem.coach && <button type="button" onClick={() => go("coach")}>{words.coach}</button>}</div>}
      </div>
    );
  }

  return (
    <>
      <div ref={slot} className="tavi-slot" data-guide="" data-open={large && !beside ? "" : undefined} />
      <div ref={corner} className="tavi-corner" data-guide="" data-still={still || undefined}
        style={spot ? { left: spot.left, top: spot.top, width: small.width * spot.scale, height: small.height * spot.scale } : { visibility: "hidden", width: small.width, height: small.height }} />
      {createPortal(
        <section className="tavi" data-size={tour.on ? "tour" : large ? "large" : "small"} data-alone={alone || undefined} data-panel={panel === "hello" && !answer ? undefined : "open"} aria-label="Tavi" lang={lang}
          dir={lang === "he" ? "rtl" : "ltr"}>
          {large ? <>
            {!alone && figure}
            <div className="tavi-tools">
              {!tour.on && <button type="button" aria-label={words.smaller} title={words.smaller} onClick={() => leave("small")}><Minus aria-hidden="true" /></button>}
              <button type="button" aria-label={words.away} title={words.away} onClick={() => leave("gone")}><X aria-hidden="true" /></button>
            </div>
            {card}
          </> : <>
            <button type="button" className="tavi-open" aria-label={talking ? words.stop : words.open}
              onClick={() => talking ? silence() : show("large")}>{figure}</button>
            <button type="button" className="tavi-away" aria-label={words.away} title={words.away} onClick={() => leave("gone")}><X aria-hidden="true" /></button>
          </>}
        </section>, holder)}
      {tour.ring}
    </>
  );
}
