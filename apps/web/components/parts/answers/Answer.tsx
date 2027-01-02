"use client";

import { Quiet } from "../../look";
import { useNewLook } from "../../look/mark";
import { WritingArea } from "@/components/coach-crisis/WritingField";
import {
  BookOpen,
  Calendar,
  Copy,
  Ellipsis,
  FileText,
  Globe,
  MessageCircle,
  RotateCcw,
  SlidersHorizontal,
  Square,
  StickyNote,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  X,
} from "lucide-react";
import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { emergencyAnswer, phoneLine } from "../../../lib/ai/crisis";
import { useVoiceCheck } from "../../../lib/first-words-client";
import {
  type AnswerPort,
  type AnswerTurn,
  type Citation,
  coach,
  type DeviceReader,
  presentation,
  type Vote,
} from "../../../lib/parts/answers";
import {
  ReadAloudButton,
  currentlyReading,
  speak,
  speechApi,
  spokenText,
  stopSpeaking,
  useSpeechLang,
} from "../../chat/ReadAloudButton";
import { AnswerText, Help, ReplyHelp, useHelpGate } from "../../coach-crisis/Help";
import { Drafts } from "../../flow/Pages";
import css from "./Answer.module.css";

const kinds = {
  note: ["My note", StickyNote],
  calendar: ["My calendar", Calendar],
  file: ["My file", FileText],
  link: ["Web page", Globe],
  chat: ["My chat", MessageCircle],
  knowledge: ["Tempo guide", BookOpen],
  skill: ["Tempo skill", BookOpen],
} as const;
const settings = "tempo-answer-reader";
const speeds = [0.75, 1, 1.25, 1.5, 2];
function preferences() {
  try {
    const value = JSON.parse(localStorage.getItem(settings) || "{}");
    return {
      speed: speeds.includes(value.speed) ? Number(value.speed) : 1,
      voice: String(value.voice || ""),
    };
  } catch {
    return { speed: 1, voice: "" };
  }
}
function Tool({
  name,
  children,
  run,
  pressed,
  disabled,
}: {
  name: string;
  children: ReactNode;
  run: () => void;
  pressed?: boolean;
  disabled?: boolean;
}) {
  const Press = useNewLook() ? Quiet : "button";
  return (
    <Press
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={run}
    >
      {children}
    </Press>
  );
}
function failure(e: unknown) {
  return e instanceof Error && e.message === "access"
    ? "This answer isn’t available to this account."
    : "Couldn’t connect. Try again.";
}
type Props = {
  turn: AnswerTurn;
  question?: string;
  blocked?: boolean;
  draft?: string;
  retry: (text: string) => void;
  port?: AnswerPort;
  reader?: DeviceReader;
  children?: ReactNode;
};

// Supersede an earlier permission check too, before it can start a stale reply.
let active: AbortController | undefined;
export default function Answer({
  turn,
  question,
  blocked,
  draft,
  retry,
  port = coach,
  reader,
  children,
}: Props) {
  const { id, content, sources } = turn;
  const view = useMemo(() => presentation(content, sources), [content, sources]);
  const check = useVoiceCheck();
  const lang = useSpeechLang();
  const gate = useHelpGate();
  const [notice, tell] = useState("");
  const [current, mark] = useState(-1);
  const [pending, wait] = useState(false);
  const [voices, list] = useState<SpeechSynthesisVoice[]>([]);
  const [prefs, choose] = useState({ speed: 1, voice: "" });
  const [panel, show] = useState<"sources" | "feedback" | "voice" | null>(null);
  const [vote, setVote] = useState<Vote>(turn.vote ?? 0);
  const [helpOpen, setHelpOpen] = useState(false);
  const drafts = useContext(Drafts);
  const scope = "answer-feedback:" + id;
  const [reason, setReason] = useState(() => drafts?.pages.get(scope)?.body ?? "");
  function write(body: string) {
    setReason(body);
    if (!drafts) return;
    if (body) drafts.pages.set(scope, { title: "", body, inline: "", base: { title: "", body: "" } });
    else drafts.pages.delete(scope);
    drafts.flush();
  }
  const [saving, save] = useState(false);
  const [details, load] = useState<Citation[]>();
  const [issue, report] = useState("");
  const [target, focus] = useState("");
  const sheet = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const session = useRef<AbortController | null>(null);
  // Use the same combined input as HelpFirst for typing and submit. Both share one dismissal.
  const warning = panel === "feedback" ? gate.read("", [reason], reason) : null;
  const playing = current >= 0 || pending;
  const sharedVoice = process.env.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE === "1";
  const locked = blocked || emergencyAnswer(content);
  function stop() {
    generation.current++;
    session.current?.abort();
    if (currentlyReading() === id) stopSpeaking();
    tell("");
    mark(-1);
    wait(false);
  }
  useEffect(() => {
    if (locked) {
      active?.abort();
      stopSpeaking();
      mark(-1);
      wait(false);
      show(null);
    }
    return () => {
      if (active === session.current) active = undefined;
      generation.current++;
      session.current?.abort();
      if (currentlyReading() === id) stopSpeaking();
    };
  }, [id, locked]);
  useEffect(() => {
    if (!panel) return;
    const dialog = sheet.current;
    dialog?.showModal();
    if (panel === "voice") {
      const refresh = () => list(speechApi()?.synth.getVoices?.() ?? []);
      refresh();
      window.speechSynthesis?.addEventListener?.("voiceschanged", refresh);
      return () => window.speechSynthesis?.removeEventListener?.("voiceschanged", refresh);
    }
    if (panel === "sources" && view.sources.length) {
      dialog?.querySelector<HTMLElement>('[data-ref="' + target + '"]')?.focus();
      let active = true;
      port.sources(id).then(
        (rows) => {
          if (active) load(rows);
        },
        (e) => {
          if (active) report(failure(e));
        }
      );
      return () => {
        active = false;
      };
    }
  }, [panel, id, port, target, view.sources.length]);

  async function listen() {
    if (playing) {
      stop();
      return;
    }
    const api = speechApi();
    if (!api && !reader) {
      tell("Reading aloud isn’t available on this device.");
      return;
    }
    active?.abort();
    stopSpeaking();
    const controller = new AbortController();
    active = controller;
    session.current = controller;
    const token = ++generation.current;
    controller.signal.addEventListener(
      "abort",
      () => {
        if (generation.current !== token) return;
        generation.current++;
        mark(-1);
        wait(false);
        tell("");
      },
      { once: true }
    );
    wait(true);
    tell("Checking voice access…");
    const allowed = await check();
    if (generation.current !== token) return;
    wait(false);
    if (!allowed) {
      tell("Check voice access in Settings.");
      return;
    }
    tell("");
    if (reader) {
      try {
        wait(true);
        for (const [index, line] of view.lines.entries()) {
          const words = spokenText(line.speech);
          if (!words) continue;
          controller.signal.throwIfAborted();
          await reader.speak(words, controller.signal, () => {
            if (!controller.signal.aborted) mark(index);
          });
        }
      } catch {
        if (!controller.signal.aborted) tell("Couldn’t start reading.");
      } finally {
        if (!controller.signal.aborted) {
          mark(-1);
          wait(false);
        }
      }
      return;
    }
    const pref = preferences();
    function next(index: number) {
      if (generation.current !== token || !api) return;
      while (index < view.lines.length && !spokenText(view.lines[index].speech)) index++;
      if (index === view.lines.length) {
        mark(-1);
        return;
      }
      mark(index);
      try {
        speak(id, view.lines[index].speech, lang, {
          Utterance: api.Utterance,
          synth: {
            cancel: () => api.synth.cancel(),
            getVoices: () => api.synth.getVoices?.() ?? [],
            speak: (utterance) => {
              utterance.rate = pref.speed;
              const voice = api.synth.getVoices?.().find((v) => v.voiceURI === pref.voice);
              if (voice) utterance.voice = voice;
              const end = utterance.onend;
              utterance.onend = (event) => {
                if (generation.current !== token) return;
                if (currentlyReading() !== id) {
                  mark(-1);
                  return;
                }
                end?.call(utterance, event);
                next(index + 1);
              };
              const error = utterance.onerror;
              utterance.onerror = (event) => {
                error?.call(utterance, event);
                if (generation.current !== token) return;
                mark(-1);
                if (!["canceled", "interrupted"].includes(event.error))
                  tell("Couldn’t read this. Try another voice.");
              };
              api.synth.speak(utterance);
            },
          },
        });
      } catch {
        stop();
        tell("Couldn’t start reading.");
      }
    }
    next(0);
  }
  async function rate(value: Vote) {
    if (saving || helpOpen || (value === -1 && warning) || locked) return;
    save(true);
    tell("");
    report("");
    try {
      await port.vote(id, value, value === -1 ? reason : undefined);
      setVote(value);
      if (value === -1) write("");
      sheet.current?.close();
      tell(value ? "Saved. Press again to undo." : "Feedback removed.");
    } catch (e) {
      if (sheet.current?.open) report(failure(e));
      else tell(failure(e));
    } finally {
      save(false);
    }
  }
  function open(ref = "") {
    load(undefined);
    report("");
    focus(ref);
    show("sources");
  }
  const Sources = useNewLook() ? Quiet : "button";
  const numbers = new Map(view.sources.map((s, i) => [s.ref, i + 1]));
  const title =
    panel === "sources" ? "Sources" : panel === "feedback" ? "What didn’t help?" : "Reading voice";
  if (locked)
    return (
      <>
        <p className="tp-msg__text" dir="auto">
          <AnswerText text={view.words} />
        </p>
        <ReplyHelp text={content} />
      </>
    );
  return (
    <div className={css.answer} data-component="AnswerTools">
      <p className="tp-msg__text" dir="auto">
        {view.lines.map((line, i) => {
          const body = phoneLine(line.speech) ? (
            <AnswerText key={i} text={line.speech} />
          ) : (
            line.parts.map((part) =>
              part.refs.length
                ? part.refs.map((ref) => (
                    <button
                      type="button"
                      key={ref}
                      className={css.tag}
                      aria-label={"Source " + numbers.get(ref)}
                      onClick={() => open(ref)}
                    >
                      {numbers.get(ref)}
                    </button>
                  ))
                : part.text
            )
          );
          return i === current ? <mark key={i}>{body}</mark> : <span key={i}>{body}</span>;
        })}
      </p>
      <ReplyHelp text={content} />
      <fieldset className={css.row} aria-label="Answer actions">
        <Tool
          name="Copy"
          run={async () => {
            try {
              await navigator.clipboard.writeText(view.words);
              tell("Copied.");
            } catch {
              tell("Select the answer and copy it on your device.");
            }
          }}
        >
          <Copy />
        </Tool>
        {sharedVoice ? <ReadAloudButton id={id} text={view.words} /> : <Tool name={playing ? "Stop reading" : "Read aloud"} run={listen}>
          {playing ? <Square /> : <Volume2 />}
        </Tool>}
        <Tool
          name="Helpful"
          disabled={saving}
          pressed={vote === 1}
          run={() => void rate(vote === 1 ? 0 : 1)}
        >
          <ThumbsUp />
        </Tool>
        <Tool
          name="Not helpful"
          disabled={saving}
          pressed={vote === -1}
          run={() => {
            if (vote === -1) void rate(0);
            else {
              report("");
              active?.abort();
              stopSpeaking();
              show("feedback");
            }
          }}
        >
          <ThumbsDown />
        </Tool>
        <Sources type="button" className={css.sources} onClick={() => open()}>
          <span aria-hidden="true">
            {[...new Set(view.sources.map((s) => s.kind))].slice(0, 2).map((kind) => {
              const Icon = kinds[kind][1];
              return <Icon key={kind} />;
            })}
          </span>
          {view.sources.length ? (
            <>
              Sources <span>{view.sources.length}</span>
            </>
          ) : (
            "No sources"
          )}
        </Sources>
        <details className={css.more}>
          <summary aria-label="More answer options" title="More answer options">
            <Ellipsis />
          </summary>
          <div>
            {!sharedVoice && <Tool
              name="Voice and speed"
              run={() => {
                choose(preferences());
                show("voice");
              }}
            >
              <SlidersHorizontal /> Voice and speed
            </Tool>}
            <Tool
              name="Try again"
              run={() => {
                if (!question) {
                  tell("The original question isn’t available.");
                  return;
                }
                if (draft && draft !== question) {
                  tell("Finish your draft first. It’s still here.");
                  return;
                }
                stop();
                retry(question);
                tell("Check the question, then press Send.");
              }}
            >
              <RotateCcw /> Try again
            </Tool>
          </div>
        </details>
      </fieldset>
      {children}
      <output>{saving ? "Saving…" : notice}</output>
      <dialog
        ref={sheet}
        className={css.sheet}
        aria-label={title}
        onClose={() => {
          if (sheet.current?.open) return;
          show(null);
          setHelpOpen(false);
          report("");
        }}
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <header>
          <h2>{title}</h2>
          <Tool name="Close" disabled={saving} run={() => sheet.current?.close()}>
            <X />
          </Tool>
        </header>
        {panel === "sources" && (
          <>
            {!view.sources.length ? (
              <p>No sources were saved with this answer.</p>
            ) : !details && !issue ? (
              <output>Loading sources…</output>
            ) : null}
            {view.sources.map((s, i) => {
              const d = details?.find((r) => r.id === s.id && r.ref === s.ref && r.kind === s.kind);
              const [kind, Icon] = kinds[s.kind];
              return (
                <section tabIndex={-1} key={s.ref} data-ref={s.ref}>
                  <h3>
                    {i + 1}. <bdi>{s.name || kind}</bdi>
                  </h3>
                  <div>
                    <Icon aria-hidden /> {kind} ·{" "}
                    {d?.date ? new Date(d.date).toLocaleDateString() : "No date saved"}
                  </div>
                  {details &&
                    (d?.passage ? (
                      <>
                        <p>
                          {d.verified
                            ? "Passage used"
                            : "Current match · original passage not saved"}
                        </p>
                        <blockquote dir="auto">{d.passage}</blockquote>
                        {d.url?.startsWith("https://") && (
                          <a href={d.url} target="_blank" rel="noopener noreferrer">
                            Open web page
                          </a>
                        )}
                      </>
                    ) : (
                      <p>The original passage isn’t available.</p>
                    ))}
                </section>
              );
            })}
          </>
        )}
        {panel === "feedback" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void rate(-1);
            }}
          >
            <label>
              A few words (optional)
              <WritingArea
                name="goal"
                dir="auto"
                maxLength={240}
                disabled={saving}
                value={reason}
                onChange={(e) => {
                  setHelpOpen(false);
                  gate.reset();
                  write(e.target.value);
                }}
              />
            </label>
            {warning ? (
              <Help
                typing
                hint={warning.hint}
                close={() => warning.hint ? gate.close(warning) : sheet.current?.close()}
                clear={() => write("")}
              />
            ) : helpOpen ? (
              <Help close={() => setHelpOpen(false)} />
            ) : (
              <>
                <button type="button" onClick={() => setHelpOpen(true)}>
                  Help is available
                </button>
                <button type="submit" disabled={saving}>
                  {saving ? "Saving…" : "Save feedback"}
                </button>
              </>
            )}
          </form>
        )}
        {panel === "voice" && (
          <>
            <label>
              Voice
              <select
                aria-label="Voice"
                value={prefs.voice}
                onChange={(e) => choose({ ...prefs, voice: e.target.value })}
              >
                <option value="">Device default</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} · {v.lang}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Speed
              <select
                aria-label="Speed"
                value={prefs.speed}
                onChange={(e) => choose({ ...prefs, speed: Number(e.target.value) })}
              >
                {speeds.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.setItem(settings, JSON.stringify(prefs));
                  stop();
                  tell("Saved. Press Read aloud to listen.");
                  sheet.current?.close();
                } catch {
                  report("This device can’t save settings.");
                }
              }}
            >
              Save
            </button>
          </>
        )}
        {issue && <p role="alert">{issue}</p>}
      </dialog>
    </div>
  );
}
