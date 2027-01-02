"use client";

// The one microphone button. It stands beside a field, writes into it while somebody speaks, and never sends.
//   <MessageBox …/>                 has it already
//   <Spoken><Area …/></Spoken>      a field with the button under it
//   <Ear />                         inside a form that has an <EarLine /> for its words
import { Check, Mic, Square } from "lucide-react";
import { type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Lit, Quiet, Segment } from "@/components/look";
import { stopSpeaking } from "@/components/chat/ReadAloudButton";
import { Context } from "@/components/flow/ui";
import { boxNear, writeInto } from "@/lib/ear/field";
import { type Ear as Listening, type EarEnd, listen } from "@/lib/ear/listen";
import { namesIn, spell } from "@/lib/ear/names";
import { dictation } from "@/lib/ear/on";
import { type EarLang, getPack, hasPack, PackMissing, packSize, packs } from "@/lib/ear/packs";
import { understood } from "@/lib/ear/times";
import "./ear.css";

const sentences: Partial<Record<EarEnd | "silent" | "absent" | "download" | "browser", string>> = {
  refused: "The microphone is off for Tempo. You can allow it beside the address of this page. Typing always works.",
  missing: "I can’t find a microphone. Plug one in and press the button again. Typing always works.",
  busy: "Another app is using the microphone. Close it there and press the button again. Typing always works.",
  broken: "Listening stopped. Your words are still here. Press the button to go on, or type.",
  silent: "I heard no words. Press the button and try once more, or type.",
  download: "The download did not finish. Try again when you are online. Typing always works.",
  absent: "Speaking isn’t ready on this site yet. Its files are missing here. Typing always works.",
  browser: "This browser can’t listen on the device. Typing always works.",
};
type State =
  | { at: "rest" }
  | { at: "offer" }
  | { at: "coming"; part: number }
  | { at: "here" }
  | { at: "opening" }
  | { at: "listening" }
  | { at: "finishing" }
  | { at: "heard"; times: string[] }
  | { at: "sorry"; why: keyof typeof sentences };
const languages = Object.entries(packs).map(([lang, { name }]) => [lang, name] as const) as (readonly [EarLang, string])[];
const remembered = "tempo:ear:lang";
function firstLanguage(): EarLang {
  try {
    const kept = localStorage.getItem(remembered);
    if (kept === "en" || kept === "he") return kept;
  } catch { /* Private windows can refuse. */ }
  return navigator.languages?.[0]?.startsWith("he") ? "he" : "en";
}
const able = () => typeof WebAssembly === "object" && typeof Worker === "function" && typeof DecompressionStream === "function" &&
  typeof AudioWorkletNode === "function" && "caches" in window && !!crypto.subtle;

/** Where the words of the button stand: under the field, never over anything. */
export function EarLine() {
  return dictation ? <div data-ear-line="" /> : null;
}
export function Ear(props: { off?: boolean }) {
  return dictation ? <Button {...props} /> : null;
}
/** One field with the button. With the part off it is only the field. */
export function Spoken({ children, off }: { children: ReactNode; off?: boolean }) {
  if (!dictation) return children;
  return <div className="ear-field" data-ear="">{children}<Button off={off} /><EarLine /></div>;
}

function Button({ off }: { off?: boolean }) {
  const flow = useContext(Context);
  const button = useRef<HTMLButtonElement>(null);
  const ring = useRef<HTMLElement>(null);
  const go = useRef<HTMLDivElement>(null);
  const ear = useRef<Listening>(undefined);
  const download = useRef<AbortController>(undefined);
  const [state, set] = useState<State>({ at: "rest" });
  const [lang, choose] = useState<EarLang>("en");
  const [line, find] = useState<Element | null>(null);
  useEffect(() => {
    choose(firstLanguage());
    find(button.current?.closest("[data-ear], form")?.querySelector("[data-ear-line]") ?? null);
    return () => {
      // Leaving the page ends it at once. The words that were written stay in the draft.
      ear.current?.drop();
      download.current?.abort();
    };
  }, []);
  const on = state.at === "opening" || state.at === "listening" || state.at === "finishing";
  useEffect(() => {
    if (!on) return;
    const keys = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Only the listening ends, not the window in which the field stands.
      event.preventDefault();
      event.stopPropagation();
      ear.current?.finish();
    };
    const call = (event: Event) => { if (event.target instanceof Element && event.target.closest('a[href^="tel:"]')) ear.current?.drop(); };
    document.addEventListener("keydown", keys, true);
    document.addEventListener("click", call, true);
    return () => {
      document.removeEventListener("keydown", keys, true);
      document.removeEventListener("click", call, true);
    };
  }, [on]);
  // What was understood belongs to the words in the field. When they have been sent, it goes with them.
  const told = state.at === "heard" || state.at === "sorry";
  useEffect(() => {
    if (!told) return;
    const sent = (event: Event) => { if (event.target instanceof Element && event.target.contains(button.current)) set({ at: "rest" }); };
    document.addEventListener("submit", sent, true);
    return () => document.removeEventListener("submit", sent, true);
  }, [told]);
  const blocked = off && on;
  useEffect(() => { if (blocked) ear.current?.drop(); }, [blocked]);
  useEffect(() => {
    if (state.at === "offer" || state.at === "here") go.current?.querySelector<HTMLElement>(".look-lit")?.focus({ preventScroll: true });
    // The card pushes what stands under it. Help and Send are in the same row as the button, so they come along.
    if (state.at !== "rest") button.current?.scrollIntoView({ block: "nearest" });
  }, [state.at]);

  const start = useCallback((language: EarLang) => {
    stopSpeaking();
    const near = () => boxNear(button.current);
    const box = near();
    if (!box) return;
    const titles = (flow?.rows.tasks ?? []).toSorted((a, b) => b.updatedAt - a.updatedAt).map((task) => task.title);
    const names = namesIn(titles, language);
    // No keyboard comes up on a phone while somebody speaks. A tap into the field brings it back.
    const mode = box.getAttribute("inputmode");
    box.setAttribute("inputmode", "none");
    const keyboard = () => { if (mode === null) box.removeAttribute("inputmode"); else box.setAttribute("inputmode", mode); };
    box.addEventListener("pointerdown", keyboard, { once: true });
    // In the next picture: a focus between a press and its drawing makes Chromium lose the layout of a whole column.
    requestAnimationFrame(() => box.focus({ preventScroll: true }));
    const into = writeInto(near, () => mine.drop());
    let concern: ((text: string) => unknown) | undefined;
    void import("@/lib/server/help-scan").then(({ concernIn }) => { concern = concernIn; check(); }, () => {});
    const already = box.value;
    let words = "";
    // The numbers come while somebody speaks. Then the microphone closes, so that only they are there.
    const check = () => {
      if (!concern || !words) return;
      const whole = into.box()?.value ?? "";
      if (concern(words) || (concern(whole) && !concern(already))) mine.finish();
    };
    set({ at: "opening" });
    const mine: Listening = listen({
      lang: language, names,
      listening: () => set({ at: "listening" }),
      level: (loud) => ring.current?.style.setProperty("--ear-loud", loud.toFixed(2)),
      words: (text) => {
        words = language === "en" ? spell(text, names) : text;
        into.write(words);
        check();
      },
      end: (why) => {
        keyboard();
        into.done();
        if (ear.current === mine) ear.current = undefined;
        set(why === "left" ? { at: "rest" } : why !== "done" ? { at: "sorry", why }
          : words ? { at: "heard", times: understood(words) } : { at: "sorry", why: "silent" });
      },
    });
    ear.current = mine;
  }, [flow?.rows.tasks]);

  async function press() {
    if (on) {
      if (state.at !== "finishing") {
        ear.current?.finish();
        set((now) => (now.at === "opening" || now.at === "listening" ? { at: "finishing" } : now));
      }
      return;
    }
    if (state.at === "coming") return;
    if (state.at === "offer" || state.at === "here") return set({ at: "rest" });
    if (!able()) return set({ at: "sorry", why: "browser" });
    if (await hasPack(lang)) start(lang);
    else set({ at: "offer" });
  }
  async function change(next: EarLang) {
    choose(next);
    try { localStorage.setItem(remembered, next); } catch { /* It is asked again next time. */ }
    if (state.at === "listening" || state.at === "opening") {
      ear.current?.drop();
      if (await hasPack(next)) start(next);
      else set({ at: "offer" });
    } else if (state.at === "here" || state.at === "offer") set({ at: (await hasPack(next)) ? "here" : "offer" });
  }
  async function bring() {
    const control = new AbortController();
    download.current = control;
    set({ at: "coming", part: 0 });
    try {
      await getPack(lang, (part) => { if (!control.signal.aborted) set({ at: "coming", part }); }, control.signal);
      if (!control.signal.aborted) set({ at: "here" });
    } catch (error) {
      if (!control.signal.aborted) set({ at: "sorry", why: error instanceof PackMissing ? "absent" : "download" });
    }
  }
  const size = packSize(lang);
  const choice = <Segment label="Language you speak" options={languages} value={lang} onChange={(next) => void change(next)} />;
  return (
    <>
      <button ref={button} type="button" className="ear-button" disabled={off} data-on={on || undefined} aria-pressed={on}
        aria-busy={state.at === "opening" || state.at === "finishing" || state.at === "coming" || undefined}
        aria-label={on ? "Stop listening" : "Speak instead of typing"}
        // The field keeps the focus, and with it the numbers beside it.
        onMouseDown={(event) => { if (on) event.preventDefault(); }}
        onClick={() => void press()}>
        <i ref={ring} aria-hidden="true">{on ? <Square size={15} fill="currentColor" /> : <Mic size={21} />}</i>
      </button>
      {line && state.at !== "rest" && createPortal(
        <div ref={go} className="ear-line" data-state={state.at}>
          {(state.at === "offer" || state.at === "here") && (
            // biome-ignore lint/a11y/useSemanticElements: a fieldset would take the styles and the lock of a form
            <div className="ear-offer" role="group" aria-label="Speak instead of typing">
              <p><strong>Speak instead of typing</strong></p>
              <p>Your words are written on this device. The sound never leaves it and is not kept.</p>
              {choice}
              <div className="ear-go">
                {state.at === "here" ? <Lit size="small" onClick={() => start(lang)}>Start speaking</Lit>
                  : <Lit size="small" onClick={() => void bring()}>Download {size} MB</Lit>}
                <Quiet onClick={() => { set({ at: "rest" }); button.current?.focus(); }}>Not now</Quiet>
              </div>
              {state.at === "offer" && <small>Once for each language. You can delete it in Settings.</small>}
            </div>
          )}
          {state.at === "coming" && (
            <div className="ear-offer">
              <p>Downloading {Math.round(state.part * size)} of {size} MB. You can go on typing.</p>
              <progress aria-label="Download" value={state.part} max={1} />
              <div className="ear-go"><Quiet onClick={() => { download.current?.abort(); set({ at: "rest" }); }}>Stop the download</Quiet></div>
            </div>
          )}
          {on && <div className="ear-now">
            <output>{state.at === "opening" ? "Getting ready. One moment." : state.at === "listening" ? "Listening. Speak now." : "Writing the last words."}</output>
            {state.at === "listening" && choice}
          </div>}
          {state.at === "heard" && <output className="ear-heard">
            {state.times.length > 0 && <span className="ear-times"><Check aria-hidden="true" size={17} /> Understood: {state.times.map((time) => <b key={time} dir="auto">{time}</b>)}</span>}
            <span>Check the words. You can change them.</span>
          </output>}
          {state.at === "sorry" && <output className="ear-sorry">{sentences[state.why]}</output>}
        </div>, line)}
    </>
  );
}
