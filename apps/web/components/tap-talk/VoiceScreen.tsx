"use client";

import { type ComponentType, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Field } from "../flow/ui";
import { sentencesOf } from "../../lib/ai/sentences";
import type { Talk, VoiceState } from "./talk";
import "./voice.css";

function Sea() {
  return <svg className="voice-sea" aria-hidden="true" viewBox="0 0 390 490" preserveAspectRatio="none"
    stroke="var(--sea)" strokeWidth="2" strokeLinejoin="round">
    <path fill="white" d="M-5 161Q93 147 197 68Q266 13 401 9V499H-5Z"/>
    <path fill="var(--sea)" d="M-8 197L32 119 72 102 110 44 147 35 169 47 158 71 163 82 144 129 148 145 116 204Z"/>
    <path fill="var(--surf)" stroke="none" d="M8 172L33 121 73 104 111 45 144 36 96 118 82 128 117 62 68 123 26 152 51 121Z"/>
    <path fill="var(--blue)" stroke="none" d="M22 182L62 136 50 157 136 42 100 163 147 72 108 174 145 121 130 185Z"/>
    <path fill="white" stroke="none" d="M32 123L75 104 111 44 142 37 114 50 77 105ZM15 160L39 121 23 159Z"/>
    <path fill="var(--blue)" d="M-4 196Q95 215 160 140Q238 40 400 36V95Q253 85 175 179Q93 257-4 212Z"/>
    <path fill="white" d="M-4 198Q87 233 171 135Q224 61 345 40L323 53Q358 43 400 45V54Q285 50 218 109Q326 59 400 83V110Q243 84 179 178Q83 257-4 213Z"/>
    <path fill="var(--sea)" d="M-4 213Q118 253 182 172Q244 87 398 111V151L333 166 383 169Q259 185 219 263Q136 317-4 261Z"/>
    <path fill="var(--blue)" d="M-6 239Q55 250 116 227Q198 208 234 155Q288 91 405 124Q276 110 209 198Q136 274-6 262Z"/>
    <path fill="white" d="M-6 260Q126 283 209 207Q285 145 400 139V169Q284 186 243 246Q157 313-6 288Z"/>
    <path fill="var(--sea)" d="M-7 282Q171 323 255 220Q318 168 398 169V499H-7Z"/>
    <path fill="var(--blue)" stroke="none" d="M-6 306Q209 324 291 216L257 263 325 209Q216 362-6 347ZM0 362Q232 351 318 264Q244 390-8 384ZM0 414Q217 492 400 372V499H0Z"/>
    <path fill="white" d="M-8 251Q39 249 83 274L36 261Q221 298 309 182Q245 313 103 307L117 311Q28 311-8 307ZM-4 375Q233 428 309 316T401 266V335Q267 467 137 450Q62 418-4 418ZM-5 420Q89 446 166 461Q225 461 281 436Q172 510-5 442ZM233 493L397 354 328 431 395 397V428Z"/>
    <g fill="none" strokeWidth="1.5">
      <path d="M221 66L272 33 263 45 328 19M256 68Q325 22 397 23M37 259Q122 264 158 232M-6 239Q50 248 84 236M87 438Q224 481 330 377M176 470Q266 471 368 365"/>
      <path stroke="white" d="M198 171Q246 89 399 116M241 150Q285 117 392 126M0 323Q201 345 282 255M0 334Q167 343 207 320M3 365Q139 349 192 357M17 449L107 470M270 471L377 375"/>
      <path stroke="var(--surf)" strokeWidth="4" d="M164 109L272 57M36 287Q183 311 225 263M-4 321Q155 332 196 314M0 402Q252 469 388 297M0 481Q99 467 155 481"/>
    </g>
    <g stroke="none">
      <path fill="var(--blue)" d="M29 135L66 114 42 139 87 103 47 153 89 117 44 179 78 151 52 183 15 179 37 152 6 177ZM92 159L142 47 116 144 152 95 120 175 147 137 129 189 59 190Z"/>
      <path fill="var(--sea)" d="M-4 184L23 169 4 189 45 169 28 185 85 155 56 184 112 158 95 178 121 173 96 186 36 183ZM85 129L116 85 92 143 122 103 64 174 91 135 72 146ZM288 16L337 5 311 15M238 88L265 62 256 79 277 72M355 36L403 28 398 34Z"/>
      <path fill="var(--sky)" d="M12 165L36 121 61 113 37 126ZM72 108L111 46 139 40 112 52 86 103 101 69ZM104 168L130 102 119 141 145 106ZM225 104Q291 74 395 88L392 93Q291 77 225 104ZM4 375Q196 413 301 327Q224 414 4 375Z"/>
      <path fill="white" d="M0 184Q55 201 67 178L57 188 85 182 74 189 117 186Q37 213 0 188ZM50 217Q145 225 193 157L164 200 175 196Q118 229 50 217ZM258 136Q312 96 405 112L397 120Q322 103 258 136ZM41 338Q202 345 265 294Q198 355 41 338ZM49 445Q212 507 304 422Q226 503 49 445Z"/>
      <path fill="var(--surf)" d="M0 307Q137 320 223 288Q165 323 0 316ZM1 353Q214 349 253 315Q208 366 0 361ZM0 383L62 392 24 382 119 396 70 396 138 413 29 400 58 411 0 392ZM136 433Q236 428 344 351L291 404 313 389Q239 444 136 433ZM199 455Q271 433 388 342L338 397 365 377 274 442 308 405ZM300 490Q370 435 395 438V471Z"/>
    </g>
    <g strokeWidth="1" fill="none">
      <path d="M3 182L48 132M63 150L107 82M73 122L119 48M125 71L147 36M17 166L27 142M138 148L169 92M243 72Q305 18 372 30M258 87Q337 36 415 48M244 112Q304 89 398 97M6 226Q93 269 170 215M-6 275Q54 284 99 300M37 291Q162 346 293 215M10 404Q165 481 319 386M174 436Q275 407 365 304M256 475L362 381"/>
      <path stroke="white" d="M64 135L103 79M82 97L109 60M52 157L82 125M108 153L125 113M19 157L31 135M0 195Q59 211 93 198M153 190Q233 92 330 96M205 203Q269 109 378 125M172 238Q287 115 396 140M17 244L106 242M-6 347Q97 326 207 331M84 372Q216 388 332 242M80 357Q233 370 303 284M235 484L378 354M270 495L395 369"/>
    </g>
  </svg>;
}

export function Metronome({ mood }: Pick<VoiceState, "mood">) {
  return <svg className="voice-meter" data-mood={mood} viewBox="0 0 156 184" aria-hidden="true"
    fill="none" stroke="var(--sea)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
    <path strokeWidth="8" d="M40 121Q28 128 21 142M125 127Q141 118 143 122M57 162v8M99 162v8"/>
    <path fill="var(--sky)" d="M59 29C64 12 92 12 97 29L128 147Q131 165 114 165H42Q25 165 28 147Z"/>
    <path fill="var(--blue)" stroke="white" strokeWidth="3" d="M34 151q10 9 22 2t22 0 22 0 22 0l-4 9H40Z"/>
    <path fill="white" strokeWidth="3" d="M68 39Q79 26 88 39L99 97Q101 106 92 106H64Q55 106 57 97Z"/>
    <path stroke="var(--sky)" strokeWidth="3" d="M68 55h5m10 0h5M66 70h5m14 0h5M63 84h6m18 0h6"/>
    <g className="voice-arm">
      <path d="M78 112V4"/>
      <path fill="var(--surf)" d="M78 24Q52 58 78 61Q104 58 78 24Z"/>
      <path stroke="white" strokeWidth="2" d="M70 48q1 7 6 8"/>
    </g>
    {mood === "thinking" && <path d="M119 34h1m11-6h1m11 6h1" strokeWidth="7"/>}
    <g fill="var(--sea)">
      {mood === "resting" ? <path d="M55 129q5 5 10 0M91 129q5 5 10 0"/> :
      mood === "happy" ? <path d="M55 129q5-7 10 0M91 129q5-7 10 0"/> :
      <><ellipse cx="60" cy="129" rx="4" ry="5"/><ellipse cx="96" cy="129" rx="4" ry="5"/></>}
      {mood === "talking" ? <ellipse cx="78" cy="142" rx="6" ry="5"/> :
        mood === "happy" ? <path d="M68 137h20q-10 15-20 0"/> :
        mood === "thinking" ? <path d="M73 140h10"/> : <path d="M74 139q4 5 8 0"/>}
    </g>
    <path stroke="white" strokeWidth="3" d="M61 127h1m35 0h1"/>
    <path stroke="white" opacity=".8" strokeWidth="9" d="M44 140h4m60 0h4"/>
    {mood === "listening" && <path stroke="var(--surf)" strokeWidth="3" d="M145 83q7 8 0 16m6-22q10 13 0 27"/>}
  </svg>;
}

function Reply({ text }: { text: string }) {
  const last = sentencesOf(text).at(-1);
  if (!last || text.includes("\n") || !text.endsWith("?")) return <>{text}</>;
  const split = Math.max(last.start, text.lastIndexOf(" ", text.length - 18) + 1);
  return <>{text.slice(0, last.start)}<br/>{text.slice(last.start, split)}<span>{text.slice(split)}</span></>;
}

export interface VoiceSlots {
  FocusView: ComponentType<{ children: ReactNode; onClose(): void }>;
  Action: ComponentType<{ kind: "main" | "quiet" | "stop"; label: string; onClick(): void; disabled?: boolean }>;
}

function Preference({ talk, Action }: { talk: Talk; Action: VoiceSlots["Action"] }) {
  const [words, setWords] = useState("");
  return <section className="voice-question">
    <h2>Start with voice next time?</h2>
    {["Voice", "Typing", "Skip"].map(option =>
      <Action kind="quiet" key={option} label={option} onClick={() => talk.choose(option)} />)}
    <Field label="Your own words" value={words} maxLength={120} onChange={e => setWords(e.target.value)} />
    <Action kind="quiet" label="Accept" disabled={!words.trim()} onClick={() => talk.choose(words)} />
  </section>;
}

const labels = {
  idle: "Tap to talk.", type: "You can type instead.", permission: "Allow the microphone to talk.",
  thinking: "One moment…", listening: "I’m listening. Just start talking.", reply: "Your answer is here.",
};

export function VoiceScreen({ talk, onType, slots: { FocusView, Action } }: { talk: Talk; onType(): void; slots: VoiceSlots }) {
  const state = useSyncExternalStore(talk.subscribe, talk.getSnapshot, talk.getSnapshot);
  const { phase, transcript, display, question } = state;
  const idle = phase === "idle" || phase === "type";
  const mounted = useRef<Talk | null>(null);
  useEffect(() => {
    mounted.current = talk;
    return () => {
      mounted.current = null;
      // StrictMode immediately reattaches the same controller. Explicit
      // Stop and exit remain synchronous, independent of effect cleanup.
      queueMicrotask(() => {
        if (mounted.current !== talk) talk.stop();
      });
    };
  }, [talk]);
  function leave() { talk.stop(); onType(); }
  return <FocusView onClose={leave}>
    <Sea/>
    <section className="voice-words" aria-label="Conversation">
      {transcript && <p>{transcript}</p>}
      <h1 aria-live="polite"><Reply text={display || "What’s on your mind?"}/></h1>
    </section>
    <Metronome mood={state.mood}/>
    <div className="voice-actions">
      <output>{labels[phase]}</output>
      <Action kind={idle ? "main" : "stop"} label={idle ? "Talk" : "Stop"}
        onClick={() => idle ? void talk.tap() : talk.stop()} />
      <Action kind="quiet" label="Type instead" onClick={leave} />
    </div>
    {question && <Preference talk={talk} Action={Action}/>}
  </FocusView>;
}
