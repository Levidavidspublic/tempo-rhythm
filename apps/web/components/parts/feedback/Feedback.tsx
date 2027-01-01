"use client";
import { Spoken } from "@/components/ear/Ear";
import { dictation } from "@/lib/ear/on";
import { WritingArea } from "@/components/coach-crisis/WritingField";
import { useEffectEvent, useEffect, useRef, useState } from "react";
import { MessageSquareMore } from "lucide-react";
import { createPortal } from "react-dom";
import { Help, useHelpGate, type Warning } from "../../coach-crisis/Help";
import { HelpForm } from "../../flow/HelpForm";
import {
  masked,
  groups,
  layout,
  outbox,
  question,
  states,
  tempo,
  type Block,
  type Item,
  type Report,
  type State,
  type Transport,
  type Waiting,
} from "../../../lib/parts/feedback/model";
import { Picture } from "./Picture";
import "./feedback.css";

type Speech = {
  processLocally: boolean;
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
};
type Props = { uid: string; page: string; transport?: Transport; requested?: boolean; onOpen?: () => void; retryOnMount?: boolean; priorError?: { current: Report["error"] } };
type Details = Pick<Report, "width" | "height" | "page" | "error" | "version">;

function Info({ data }: { data: Details }) {
  return (
    <details>
      <summary>Screen details</summary>
      <p>
        {data.page} · {data.width} × {data.height} · Version {data.version} · Last error:{" "}
        {data.error}
      </p>
    </details>
  );
}
export default function Feedback(props: Props) {
  return <AccountFeedback key={props.uid} {...props} />;
}

function AccountFeedback({ uid, page, requested, onOpen, priorError, retryOnMount = true, transport = tempo }: Props) {
  const [ready, mount] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const speech = useRef<Speech | null>(null);
  const [listening, listen] = useState(false);
  const [kind, pick] = useState<Report["kind"]>("off");
  const [words, setWords] = useState("");
  const [consent, agree] = useState(false);
  const [picture, draw] = useState<Block[]>([]);
  const [meta, details] = useState<Details>();
  const [notice, say] = useState("");
  const [items, show] = useState<Item[]>([]);
  const [pending, queue] = useState<Waiting[]>([]);
  const [manager, manage] = useState(false);
  const [waiting, count] = useState(0);
  const [inbox, review] = useState(false);
  const [pictureYes, allowPicture] = useState(false);
  const [filter, select] = useState("all");
  const [ask, promptDay] = useState(0);
  const [quiet, mute] = useState(false);
  const [busy, wait] = useState(false);
  const [warning, warn] = useState<(Warning & { typing?: boolean }) | null>(null);
  const gate = useHelpGate();
  const localError = useRef<Report["error"]>("none");
  const error = priorError ?? localError;
  const sending = useRef(false);
  const key = "feedback-days:" + uid;
  const draftKey = "feedback-draft:" + uid;
  function draft(id = "") {
    try {
      return sessionStorage.getItem(draftKey + ":" + id);
    } catch {
      return null;
    }
  }
  function remember(value: string | null, id = "") {
    try {
      if (value === null) sessionStorage.removeItem(draftKey + ":" + id);
      else sessionStorage.setItem(draftKey + ":" + id, value);
    } catch {
      say("Device storage is off. Keep this page open.");
    }
  }
  function checkDraft(value: string) {
    const issue = gate.read(value);
    warn(issue ? { ...issue, typing: true } : null);
  }
  function write(value: string) {
    setWords(value);
    remember(value || null);
  }
  const call = (data: Parameters<Transport>[1]) => transport(uid, data);

  const latest = useRef(0);
  async function load(owner: boolean) {
    const request = ++latest.current;
    try {
      const result = await call({ op: owner ? "inbox" : "mine" });
      if (request !== latest.current) return;
      show(result.items ?? []);
      manage(!!result.manager);
      count(result.manager ? result.waiting ?? 0 : 0);
    } catch {
      say("Could not check for replies. Try again when online.");
    }
  }

  async function flush() {
    if (sending.current) return;
    sending.current = true;
    wait(true);
    try {
      const box = outbox(localStorage, uid);
      queue(box.list());
      for (const report of box.list()) {
        if (report.refused) continue;
        if (!navigator.onLine) throw Error();
        const result = await call({ op: "send", report });
        if (result.refused) {
          box.add({ ...report, refused: result.refused });
          queue(box.list());
          if (result.refused === "help") {
            if (!dialog.current?.open) open();
            review(false);
            warn({ key: JSON.stringify([report.words]) });
          }
          continue;
        }
        if (!result.ok) throw Error();
        box.remove(report.id);
        queue(box.list());
        say("Sent. Thank you.");
        await load(false);
      }
    } catch (reason) {
      say(
        reason instanceof Error && reason.message === "limit"
          ? "You sent many messages. This one waits here. Try again later."
          : "Not sent. Your words are still here."
      );
    } finally {
      sending.current = false;
      wait(false);
    }
  }

  // The launcher already checked this account's queue. Opening an empty form
  // must not start a second flush while the person is typing their first report.
  const initialRetry = useRef(retryOnMount);
  const retryPending = useEffectEvent(flush);
  const restoreDraft = useEffectEvent(() => {
    const saved = draft() ?? "";
    setWords(saved);
    checkDraft(saved);
  });
  useEffect(() => {
    restoreDraft();
    mount(true);
    const script = () => {
      error.current = "script";
    };
    const promise = () => {
      error.current = "promise";
    };
    const retry = () => void retryPending();
    try {
      const start = Number(localStorage.getItem(key)) || Date.now();
      localStorage.setItem(key, String(start));
      const off = localStorage.getItem(key + "-off") === "yes";
      mute(off);
      if (!off) promptDay(question(start, Number(localStorage.getItem(key + "-last")), Date.now()));
    } catch {
      say("Device storage is off.");
    }
    if (initialRetry.current) retry();
    window.addEventListener("online", retry);
    window.addEventListener("error", script);
    window.addEventListener("unhandledrejection", promise);
    return () => {
      speech.current?.abort();
      window.removeEventListener("online", retry);
      window.removeEventListener("error", script);
      window.removeEventListener("unhandledrejection", promise);
    };
  }, [key, error]);

  const openFromMenu = useEffectEvent(() => {
    open();
    onOpen?.();
  });
  useEffect(() => {
    if (ready && requested) openFromMenu();
  }, [ready, requested]);

  function open() {
    if (!meta || (!words && !picture.length))
      details({
        page,
        width: innerWidth,
        height: innerHeight,
        version: process.env.TEMPO_BUILD_REVISION?.slice(0, 12) || "0.1.0",
        error: error.current,
      });
    review(false);
    show([]);
    say("");
    dialog.current?.showModal();
    void load(false);
  }
  function stop() {
    speech.current?.abort();
    speech.current = null;
    listen(false);
  }
  function speak() {
    const browser = window as Window & {
      SpeechRecognition?: new () => Speech;
      webkitSpeechRecognition?: new () => Speech;
    };
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    const fallback = () =>
      say("On-device speech is unavailable. Type or use your keyboard microphone.");
    try {
      if (!Engine) return fallback();
      const mic = new Engine();
      if (!("processLocally" in mic)) return fallback();
      mic.processLocally = true;
      mic.lang = navigator.language;
      mic.onresult = (e) => {
        if (speech.current !== mic) return;
        const value = (words + " " + e.results[0][0].transcript).trim();
        write(value);
        warn(gate.read(value));
      };
      mic.onerror = fallback;
      mic.onend = () => {
        if (speech.current === mic) stop();
      };
      speech.current = mic;
      mic.start();
      listen(true);
      say("");
    } catch {
      stop();
      fallback();
    }
  }
  function dismiss() {
    try {
      if (ask) localStorage.setItem(key + "-last", String(ask));
      promptDay(0);
    } catch {
      say("Could not save this choice.");
    }
  }
  async function send() {
    const issue = gate.read(words);
    if (issue) {
      warn(issue);
      return;
    }
    if (!meta || !words.trim() || busy || words.length > 1000) return;
    if (picture.length && !pictureYes) {
      say("Look at the picture, then say yes to send it.");
      return;
    }
    const report: Report = {
      ...meta,
      kind,
      words: words.trim(),
      consent,
      picture: pictureYes ? masked(picture) : [],
      id: crypto.randomUUID(),
    };
    try {
      const box = outbox(localStorage, uid);
      // The same message typed again keeps its first id, so it can arrive only once.
      const mark = (item: Report) =>
        JSON.stringify([item.words, item.kind, item.consent, item.picture]);
      if (!box.list().some((item) => !item.refused && mark(item) === mark(report))) box.add(report);
    } catch {
      say("No space to save. Your words are still here.");
      return;
    }
    write("");
    agree(false);
    draw([]);
    allowPicture(false);
    dismiss();
    gate.reset();
    await flush();
  }
  async function undo(id: string, local = false) {
    try {
      if (local) {
        const box = outbox(localStorage, uid);
        box.remove(id);
        queue(box.list());
      } else {
        if (!(await call({ op: "undo", id })).ok) throw Error();
        show(items.filter((i) => i.id !== id));
      }
      say("Removed.");
    } catch {
      say("Could not remove it. Try again.");
    }
  }

  if (!ready) return null;
  const label = page !== "coach" && ask
    ? ask === 3 ? "How is Tempo?" : "What could be better?"
    : "Something is off";
  const status = pending.some((item) => item.refused) ? " · Not sent" : pending.length ? " · Waiting" : "";
  return createPortal(
    <div data-feedback="">
      <button type="button" className="feedback-launch" aria-haspopup="dialog"
        aria-label={label + status} title={label + status} onClick={open}>
        <MessageSquareMore size={22} aria-hidden="true" />
        <bdi>{label}{status}</bdi>
      </button>
      <dialog ref={dialog} aria-labelledby="feedback-title" onClose={stop}>
        <div className="feedback-head">
          <h2 id="feedback-title">{inbox ? "Tester feedback" : "Tell us"}</h2>
          <button type="button" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        {!inbox && (
          <>
            {warning && (
              <Help
                typing={warning.typing}
                hint={warning.hint}
                close={() => {
                  gate.close(warning);
                  warn(null);
                }}
              />
            )}
            {ask > 0 && (
              <p>
                {ask === 3 ? "How is Tempo so far?" : "What could be better?"}{" "}
                <button type="button" onClick={dismiss}>
                  Skip
                </button>
              </p>
            )}
            <div className="feedback-row">
              <button type="button" aria-pressed={kind === "off"} onClick={() => pick("off")}>
                Something is off
              </button>
              <button type="button" aria-pressed={kind === "like"} onClick={() => pick("like")}>
                I like this
              </button>
            </div>
            <label htmlFor="feedback-note">
              <bdi>{kind === "off" ? "What went wrong?" : "What worked well?"}</bdi>
            </label>
            <Spoken>
            <WritingArea
              id="feedback-note"
              dir="auto"
              rows={3}
              value={words}
              readOnly={listening}
              onChange={(e) => {
                write(e.target.value);
                gate.reset();
                checkDraft(e.target.value);
                say("");
              }}
            />
            </Spoken>
            <div className="feedback-row">
              {!dictation && <button type="button" onClick={listening ? stop : speak}>
                {listening ? "Stop listening" : "Speak"}
              </button>}
              <button
                type="button"
                onClick={() => {
                  if (picture.length) {
                    draw([]);
                    allowPicture(false);
                  } else if (meta) {
                    const blocks = layout(document, meta.width, meta.height);
                    if (blocks.length) {
                      draw(blocks);
                      allowPicture(false);
                    } else say("Could not take a picture.");
                  }
                }}
              >
                {picture.length ? "Remove picture" : "Add picture"}
              </button>
            </div>
            {meta && picture.length > 0 && (
              <Picture
                {...meta}
                picture={picture}
                change={(blocks) => {
                  draw(blocks);
                  allowPicture(false);
                }}
              />
            )}
            {picture.length > 0 && !pictureYes && (
              <button type="button" onClick={() => allowPicture(true)}>
                Yes, send this picture
              </button>
            )}
            {picture.length > 0 && pictureYes && <p>This picture will go with the message.</p>}
            {meta && <Info data={meta} />}
            <label>
              <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} />{" "}
              Include this in research counts
            </label>
            <button
              type="button"
              className="feedback-send"
              disabled={!words.trim() || busy || listening || (!!warning && !warning.typing) || words.length > 1000 || (picture.length > 0 && !pictureYes)}
              onClick={send}
            >
              Send
            </button>
            {words.length > 1000 && <p>Shorten to 1,000 characters to send.</p>}
          </>
        )}
        <output>{notice}</output>
        {!inbox &&
          pending.map((item) => (
            <div key={item.id}>
              <bdi>{item.words}</bdi> · {item.refused === "help"
                ? "Not sent. Kept on this device."
                : item.refused === "large"
                  ? "Not sent. The report is too large."
                  : item.refused ? "Not sent. Check the report and send again." : "Waiting"}{" "}
              <button type="button" disabled={busy} onClick={() => void undo(item.id, true)}>
                Undo
              </button>
            </div>
          ))}
        {!inbox && pending.some((item) => !item.refused) && (
          <button type="button" disabled={busy} onClick={() => void flush()}>
            Try again
          </button>
        )}
        {manager && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              stop();
              review(!inbox);
              show([]);
              void load(!inbox);
            }}
          >
            {inbox ? "My messages" : waiting ? "Owner inbox · " + waiting + " waiting" : "Owner inbox"}
          </button>
        )}
        {inbox && (
          <label>
            Show{" "}
            <select value={filter} onChange={(e) => select(e.target.value)}>
              {["all", ...states].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        {!inbox && items.length > 0 && <h3>My messages</h3>}
        {groups(items.filter((i) => !inbox || filter === "all" || i.state === filter)).map(
          (group) => (
            <section key={group[0].id}>
              {group.length > 1 && <h3>{group.length} similar messages</h3>}
              {group.map((item) => (
                <article key={item.id}>
                  <p>
                    {item.kind === "off" ? "Something is off" : "I like this"} · {item.state}
                  </p>
                  <p dir="auto">{item.words}</p>
                  {inbox ? (
                    <>
                      <Info data={item} />
                      {item.picture.length > 0 && <Picture {...item} />}
                      <HelpForm goal="answer">
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const data = new FormData(e.currentTarget);
                            const state = String(data.get("state")) as State;
                            const original = String(data.get("answer"));
                            const answer = original.trim();
                            if (answer.length > 1000) {
                              say("Shorten to 1,000 characters to save.");
                              return;
                            }
                            try {
                              if (!(await call({ op: "answer", id: item.id, state, answer })).ok)
                                throw Error();
                              if (draft(item.id) === original) remember(null, item.id);
                              say("Saved.");
                              await load(true);
                            } catch {
                              say("Could not save. Try again.");
                            }
                          }}
                        >
                          <label>
                            State{" "}
                            <select name="state" defaultValue={item.state}>
                              {states.map((s) => (
                                <option key={s}>{s}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Answer
                            <WritingArea
                              dir="auto"
                              name="answer"
                              defaultValue={draft(item.id) ?? item.answer}
                              onChange={(e) => remember(e.target.value, item.id)}
                            />
                          </label>
                          <button type="submit">Save answer</button>
                        </form>
                      </HelpForm>
                    </>
                  ) : (
                    <>
                      {item.answer && (
                        <p>
                          Reply · <bdi>{item.answer}</bdi>
                        </p>
                      )}
                      <button type="button" onClick={() => void undo(item.id)}>
                        Undo send
                      </button>
                    </>
                  )}
                </article>
              ))}
            </section>
          )
        )}
        {!inbox && (
          <label>
            <input
              type="checkbox"
              checked={!quiet}
              onChange={() => {
                try {
                  localStorage.setItem(key + "-off", quiet ? "no" : "yes");
                  mute(!quiet);
                  promptDay(0);
                } catch {
                  say("Could not save this choice.");
                }
              }}
            />{" "}
            Ask me on days 3 and 10
          </label>
        )}
      </dialog>
    </div>,
    document.querySelector('[data-look-slot="feedback"]') ?? document.querySelector("[data-tempo-flow] .topbar") ?? document.body
  );
}
