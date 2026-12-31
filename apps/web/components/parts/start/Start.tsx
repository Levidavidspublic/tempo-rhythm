import { WritingArea } from "@/components/coach-crisis/WritingField";
import { useContext, useEffect, useRef, useState } from "react";
import { useVoice } from "@/lib/guide/voice";
import { reason } from "@/lib/insforge/flow/contract";
import { readDisplay } from "@/lib/device-display";
import {
  acceptable,
  answer,
  breaks,
  divisible,
  focusOptions,
  included,
  type Key,
  type Length,
  lengths,
  limit,
  multi,
  pending,
  questions,
  settings,
  type Sheet,
  type Snapshot,
  standard,
  steps,
} from "@/lib/parts/start/model";
import {
  exchange,
  type Skills,
  coachSkills,
  welcome,
  type Welcome,
  exampleSettings,
  type SettingsPort,
} from "@/lib/parts/start/ports";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { Drafts } from "../../flow/Pages";
import { Button, useFlow } from "../../flow/ui";
import styles from "./start.module.css";

type Page = "choose" | "ask" | "edit" | "step" | "review";
const empty: Sheet = { length: "1 minute", answers: {} };
function message(e: unknown, key?: Key) {
  switch (reason(e)) {
    case "validation":
      return key === "quiet" || key === "first"
        ? "These times were not saved. Check quiet time and message times in Settings or choose another answer."
        : "This answer was not saved. Check it and try again.";
    case "session":
    case "forbidden":
      return "This account cannot open these answers. Check your sign-in.";
    case "conflict":
      return "This task changed in Today. I left it alone. You can skip this question.";
    case "stale":
      return "Another tab saved changes. Copy any words you want to keep before opening the latest answers.";
    default:
      return "I could not confirm your answers. Please try again.";
  }
}
function nextPage(sheet: Sheet): [Page, Key, string] {
  const d = sheet.draft;
  if (d && (d.key !== "small" || divisible(sheet.answers.task))) return [d.key in sheet.answers ? "edit" : "ask", d.key, d.text];
  const q = pending(sheet)[0];
  if (q) return ["ask", q[1], q[1] === "focus" || q[1] === "read" ? standard[q[1]] : ""];
  return [sheet.length === "15 minutes" ? "review" : "step", "look", ""];
}
function sample(key: Key, value: string) {
  const first = value.split(", ")[0];
  if (key === "tone")
    return (
      {
        Gentle: "When you’re ready, try one small step.",
        "Like a friend": "Let’s do one thing together.",
        Direct: "Pick one thing. Start now.",
      } as Record<string, string>
    )[value];
  if (key === "mode")
    return value === "Simple"
      ? "Water the plants"
      : value === "Standard"
        ? "Water the plants · 9 am"
        : "Water the plants · 9 am · 5 minutes · Home";
  if (key === "look") return "One thing at a time.";
  if (key === "hard" && first)
    return "Suggested menu · " + (settings(key, value)["MODE-MENU"] as string[]).join(" · ");
  if (key === "first" && value.startsWith("In the"))
    return "I can save this choice. Messages stay off until Tempo can send in just that time.";
  if (key === "skills")
    return "In Coach, choose Coaching skills. Only My skills handles your file and asks what to keep.";
  if (key === "connect") return "Choose a connection to set up later. Nothing connects here.";
  if (key === "read") return "This saves a preference. It does not give access or send your words.";
  return "";
}
export default function Start({
  close,
  guide = welcome,
  skills,
  preferences = exampleSettings,
  followUp = false,
}: {
  close: (decline?: boolean) => void;
  guide?: Welcome;
  skills?: Skills;
  preferences?: SettingsPort;
  followUp?: boolean;
}) {
  const { uid, day, device, toggle, account, go, focus, setFocus, refreshAccount } = useFlow();
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState<Snapshot>();
  const [page, show] = useState<Page>("choose");
  const [key, ask] = useState<Key>("look");
  const [text, write] = useState("");
  const [help, setHelp] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [stale, conflict] = useState(false);
  const [undo, remember] = useState<Sheet>();
  const revision = useRef(0);
  const chain = useRef(Promise.resolve());
  const locked = useRef(false);
  const sheet = saved?.sheet ?? empty;
  const a = sheet.answers;
  const question = questions.find((q) => q[1] === key)!;
  const editing = page === "edit" || page === "ask";
  const free = ["task", "name", "helps", "areas"].includes(key);
  const gate = useHelpGate();
  // Use HelpFirst's full form check while typing too. One gate owns dismissal.
  const warning = editing ? gate.read("", [text], text) : null;
  const drafts = useContext(Drafts);
  const draftKey = "form:start:" + uid;
  const latest = useRef(0);
  function pendingText(value?: string, scope = draftKey) {
    if (!drafts) return;
    if (value === undefined) drafts.pages.delete(scope);
    else
      drafts.pages.set(scope, {
        title: key,
        body: value,
        inline: "",
        base: { title: "", body: "" },
      });
    drafts.flush();
  }
  const voice = useVoice((words) => {
    const match = question[4].find((v) => v.toLowerCase() === words.trim().toLowerCase());
    if (match) select(match);
    else if (free) change(text ? text + " " + words : words);
    else if (
      key === "focus" &&
      [...focusOptions, ...breaks].some((o) => o.toLowerCase() === words.trim().toLowerCase())
    ) {
      const [work, rest] = (text || standard.focus).split(" / ");
      const match = (v: string) => v.toLowerCase() === words.trim().toLowerCase();
      change((focusOptions.find(match) ?? work) + " / " + (breaks.find(match) ?? rest));
    } else if (gate.read(words)) change(words);
    else warn("Try saying one of the choices as written.");
  });
  const stop = voice.stop;
  const [speak, setSpeak] = useState(false);
  const title =
    page === "choose"
      ? "How much time do you have?"
      : page === "review"
        ? "This is how Tempo works for you"
        : page === "step"
          ? "Your day"
          : question[3];
  function open(next: Page, k: Key = "look", value = "") {
    setHelp(false);
    stop();
    gate.reset();
    const parked = next === "edit" || next === "ask" ? drafts?.pages.get(draftKey + ":" + k) : null;
    write(parked?.body ?? value);
    warn("");
    ask(k);
    show(next);
  }
  async function load() {
    wait(true);
    warn("");
    try {
      const data = await exchange(uid);
      const local = drafts?.pages.get(draftKey);
      const restored = questions.find((q) => q[1] === local?.title);
      if (data.sheet && !locked.current && local && restored)
        data.sheet.draft = { key: restored[1], text: local.body };
      revision.current = data.revision;
      locked.current = false;
      conflict(false);
      remember(undefined);
      if (data.sheet) data.sheet = withSettings(data.sheet.length, data);
      setSaved(data);
      if (
        data.sheet &&
        followUp &&
        !data.sheet.draft &&
        !pending(data.sheet).length &&
        data.sheet.length !== "15 minutes"
      ) {
        const grown = withSettings(lengths[lengths.indexOf(data.sheet.length) + 1], data);
        setSaved({ ...data, sheet: grown });
        open(...nextPage(grown));
      } else if (data.sheet) open(...nextPage(data.sheet));
      else open("choose");
    } catch (e) {
      warn(message(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    const opener = document.activeElement;
    const node = dialog.current!;
    node.showModal();
    return () => {
      stop();
      node.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [stop]);
  // Read once per account. The launcher keys the whole dialog by uid.
  const initial = useRef(load);
  useEffect(() => {
    void initial.current();
  }, []);
  useEffect(() => {
    const heading = dialog.current?.querySelector("h2");
    if (saved && heading?.textContent === title) {
      heading.focus();
      dialog.current?.scrollTo(0, 0);
    }
  }, [saved, title]);
  const say = voice.say;
  useEffect(() => {
    if (speak && voice.enabled) {
      setSpeak(false);
      void say(title, text);
    }
  }, [speak, voice.enabled, say, title, text]);

  function apply(s: Sheet, previous: Sheet) {
    const values = s.answers;
    const sync = (k: keyof typeof device, on: boolean) => {
      if (device[k] !== on) toggle(k);
    };
    if (
      values.look !== previous.answers.look &&
      (previous.answers.look !== undefined || (key === "look" && editing))
    ) {
      sync("largeText", !!values.look && values.look !== "Normal");
      sync("readingMode", !!values.look?.includes("easier"));
    }
    if (values.motion !== previous.answers.motion && values.motion !== null)
      sync("reducedMotion", !!values.motion?.startsWith("Still"));
    if (values.mode !== previous.answers.mode)
      sync("plainMode", !values.mode || values.mode === "Simple");
    if (values.name !== previous.answers.name)
      void refreshAccount().catch(() => warn("Reopen Tempo to see your new name."));
  }
  // Serialize draft and final writes. A late draft can never replace an answer.
  function save(s: Sheet, after?: () => void, previous?: Sheet, keepLocal = false) {
    if (locked.current || busy || (after && (warning || help))) return;
    const version = ++latest.current;
    if (after) {
      wait(true);
      stop();
    }
    warn("");
    chain.current = chain.current.then(async () => {
      try {
        if (locked.current || (!after && version !== latest.current)) return;
        const data = await exchange(uid, { revision: revision.current, sheet: s, day });
        revision.current = data.revision;
        if (version === latest.current && !keepLocal) {
          // Skip, Cancel and Undo leave the edit available on this question only.
          if (after && free && editing) {
            const keep = text && text !== a[key] && s.answers[key] !== text && !s.draft;
            pendingText(keep ? text : undefined, draftKey + ":" + key);
          }
          // A longer local edit may have arrived while this draft was saving.
          if (after || drafts?.pages.get(draftKey)?.body === s.draft?.text) pendingText();
        }
        if (after) {
          apply(s, sheet);
          remember(previous);
          setSaved({ ...data, existing: saved?.existing });
          after();
        }
      } catch (e) {
        warn(message(e, key));
        if (reason(e) === "stale") {
          locked.current = true;
          conflict(true);
        }
      } finally {
        if (after) wait(false);
      }
    });
  }
  function change(value: string) {
    setHelp(false);
    stop();
    gate.reset();
    write(value);
    warn("");
    const risk = gate.read("", [value], value);
    if (free || warning || risk) {
      pendingText(value);
      if (drafts?.pages.has(draftKey + ":" + key)) pendingText(undefined, draftKey + ":" + key);
    }
    // Clear any saved prefix. Emergency words stay in this tab, never in the request.
    const localOnly = !!risk && !risk.hint;
    // Keep oversized edits in the tab without replacing the last valid server draft.
    if (!localOnly && value.length > limit(key)) return;
    if (localOnly && !text && !sheet.draft?.text && !latest.current) return;
    save(
      { ...sheet, draft: { key, text: localOnly ? "" : value } },
      undefined,
      undefined,
      localOnly
    );
  }
  function select(value: string) {
    if (!multi(key)) return change(value);
    let picked = text ? text.split(", ") : [];
    if (key === "read" && (value.startsWith("Only") || text.startsWith("Only"))) picked = [];
    change(
      (picked.includes(value) ? picked.filter((t) => t !== value) : [...picked, value]).join(", ")
    );
  }
  function withSettings(length: Length, data: Snapshot): Sheet {
    const display = readDisplay();
    const existing = { ...data.existing, ...preferences.existing() };
    if (display.largeText !== undefined || display.readingMode !== undefined)
      existing.look = display.readingMode
        ? "Bigger with easier letters"
        : display.largeText
          ? "Bigger"
          : "Normal";
    if (display.reducedMotion !== undefined || device.reducedMotion)
      existing.motion =
        (display.reducedMotion ?? device.reducedMotion) ? "Still and quiet" : standard.motion;
    const answers = { ...data.sheet?.answers };
    for (const [, k] of included(length)) {
      const v = existing[k];
      if (!(k in answers) && data.sheet?.draft?.key !== k && v && acceptable(k, v) && !gate.read(v))
        answers[k] = v;
    }
    return { ...data.sheet, length, answers };
  }
  function begin(length: Length) {
    if (!saved) return;
    const s = withSettings(length, saved);
    save(s, () => open(...nextPage(s)));
  }
  function finish(value: string | null) {
    if (warning || help || (value !== null && text.length > limit(key))) return;
    if (value !== null && !acceptable(key, value)) {
      warn("Choose an answer or skip this question.");
      return;
    }
    const s = answer(sheet, key, value);
    save(
      s,
      () =>
        followUp && page === "ask"
          ? close()
          : page === "edit"
            ? open("review")
            : open(...nextPage(s)),
      { length: sheet.length, answers: a }
    );
  }
  function pause() {
    if (help) {
      setHelp(false);
      return;
    }
    if (busy || warning) return;
    // Too long to save. The words wait in this tab, as with "Keep in this tab and close".
    if (editing && text.length > limit(key)) {
      if (!drafts) return;
      pendingText(text);
      return close();
    }
    if (editing) return save({ ...sheet, draft: { key, text } }, () => close());
    close();
  }
  function start() {
    if (a.task && !focus)
      setFocus({
        taskId: saved?.taskId ?? null,
        label: a.task,
        startedAt: Date.now(),
        pausedAt: null,
        pausedMs: 0,
      });
    close();
    go(a.task ? "tracking" : "today");
  }
  const next = lengths[lengths.indexOf(sheet.length) + 1];
  const split = (text || standard.focus).split(" / ");
  const look = key === "look" && editing && text ? text : a.look;
  const linked = skills ?? coachSkills(() => go("coach"));
  const hasTour =
    typeof document !== "undefined" && !!document.querySelector("[data-welcome] > button");
  return (
    <dialog
      data-start=""
      data-choice={page === "choose"}
      data-big={!!look && look !== "Normal"}
      data-easy={!!look?.includes("easier")}
      ref={dialog}
      className={styles.sheet}
      aria-labelledby="start-title"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        pause();
      }}
    >
      <fieldset disabled={busy} aria-busy={busy}>
        {!saved && !error && <output>Opening your answers…</output>}
        {saved && (
          <>
            {page !== "choose" && !warning && !help && (
              <p className={styles.eyebrow}>
                {page === "ask"
                  ? sheet.length +
                    " · " +
                    (questions.indexOf(question) + 1) +
                    " of " +
                    included(sheet.length).length
                  : "Getting to know Tempo"}
              </p>
            )}
            <h2 dir="auto" tabIndex={-1} id="start-title">
              {title}
            </h2>
            {page === "choose" && (
              <>
                <Button
                  className="link"
                  data-dismiss=""
                  aria-label="Close for now"
                  onClick={() => close(true)}
                >
                  ×
                </Button>
                {lengths.map((level, i) => (
                  <Button
                    key={level}
                    data-duration=""
                    className="link"
                    aria-label={level}
                    aria-describedby={"length-" + i}
                    onClick={() => begin(level)}
                  >
                    <span
                      aria-hidden="true"
                      className={styles.clock}
                      style={{
                        backgroundImage:
                          "conic-gradient(var(--tp-danger) " +
                          [6, 30, 90][i] +
                          "deg,transparent 0)",
                      }}
                    />
                    <span dir="auto" id={"length-" + i}>
                      <strong>{["Short", "Medium", "Long"][i]}</strong>
                      {level}.{" "}
                      {
                        [
                          "Three taps and you are in.",
                          "Your rhythm and your companion too.",
                          "All of it, and you can bring your own report.",
                        ][i]
                      }
                    </span>
                  </Button>
                ))}
                <p>You can stop at any point. I keep your place.</p>
                <Button className="link" onClick={() => close(true)}>
                  Not now
                </Button>
              </>
            )}
            {editing && (
              <section>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    finish(text);
                  }}
                >
                  {warning && (
                    <Help
                      typing
                      hint={warning.hint}
                      close={warning.hint ? () => gate.close(warning) : undefined}
                    />
                  )}
                  {!warning && (
                    <>
                      {key === "small" && (
                        <>
                          <bdi>{a.task}</bdi>
                          <ol>
                            {steps(text === "Smaller").map((v) => (
                              <li key={v}>{v}</li>
                            ))}
                          </ol>
                        </>
                      )}
                      {multi(key) && <p>Choose as many as you like.</p>}
                      <div className={styles.row}>
                        {question[4].map((choice) =>
                          choice === "My own agents" && !account.premium ? null : (
                            <Button
                              key={choice}
                              aria-label={choice}
                              aria-pressed={text.split(", ").includes(choice)}
                              onClick={() => select(choice)}
                            >
                              <span data-size={key === "look" ? choice : undefined}>
                                {choice}
                                {["tone", "look", "mode"].includes(key) && (
                                  <>
                                    <br />
                                    {sample(key, choice)}
                                  </>
                                )}
                              </span>
                            </Button>
                          )
                        )}
                      </div>
                      {key === "focus" && (
                        <>
                          <label>
                            Focus
                            <select
                              value={split[0]}
                              onChange={(e) => change(e.target.value + " / " + split[1])}
                            >
                              {focusOptions.map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Rest
                            <select
                              value={split[1]}
                              onChange={(e) => change(split[0] + " / " + e.target.value)}
                            >
                              {breaks.map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}
                      {key === "task" && <p>This makes one task on Today.</p>}
                      {key === "name" && <p>This changes your profile name.</p>}
                      {!["tone", "look", "mode"].includes(key) && sample(key, text) && (
                        <p>{sample(key, text)}</p>
                      )}
                    </>
                  )}
                  {free || warning ? (
                    <WritingArea
                      name="goal"
                      dir="auto"
                      rows={2}
                      aria-labelledby="start-title"
                      value={text}
                      onChange={(e) => change(e.target.value)}
                      placeholder="Your words"
                    />
                  ) : (
                    <input type="hidden" name="goal" value={text} />
                  )}
                  {free &&
                    !warning &&
                    (help ? (
                      <Help close={() => setHelp(false)} />
                    ) : (
                      <Button
                        className="link"
                        onClick={() => {
                          stop();
                          setHelp(true);
                        }}
                      >
                        Help is available
                      </Button>
                    ))}
                  {!warning && text.length > limit(key) && (
                    <p role="alert">
                      Keep up to {limit(key)} characters. Copy the rest before you shorten it.
                    </p>
                  )}
                  {warning ? (
                    <>
                      <Button onClick={() => change("")}>Clear answer</Button>
                      {!warning.hint && drafts && (
                        <Button
                          onClick={() => {
                            pendingText(text);
                            close();
                          }}
                        >
                          Keep in this tab and close
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      <div className={styles.row}>
                        {voice.canSpeak && (
                          <Button
                            onClick={() => {
                              if (voice.speaking) stop();
                              else {
                                if (!voice.enabled) voice.toggle();
                                setSpeak(true);
                              }
                            }}
                          >
                            {voice.speaking ? "Stop reading" : "Read aloud"}
                          </Button>
                        )}
                        {voice.canTalk && (
                          <Button onClick={voice.talk}>
                            {voice.listening ? "Stop listening" : "Speak an answer"}
                          </Button>
                        )}
                      </div>
                      {voice.canTalk && <p>Your browser may send voice to its maker.</p>}
                      {voice.error && (
                        <p role="alert">Voice is unavailable. Try pressing an answer or typing.</p>
                      )}
                      <div className={styles.row}>
                        <Button className="primary" type="submit">
                          {page === "edit" ? "Save change" : "Next"}
                        </Button>
                        <Button onClick={() => finish(null)}>Skip</Button>
                        {page === "edit" && (
                          <Button
                            onClick={() =>
                              save({ length: sheet.length, answers: a }, () => open("review"))
                            }
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </>
                  )}
                </form>
              </section>
            )}
            {page === "step" && (
              <>
                {a.task ? (
                  <>
                    <p dir="auto">{a.task}</p>
                    {divisible(a.task) && a.small && a.small !== "No" && <p>{steps(a.small === "Smaller")[0]}</p>}
                  </>
                ) : (
                  <p>No new task. On Today, add one thing when you’re ready.</p>
                )}
                <Button className="primary" onClick={start}>
                  {a.task
                    ? sheet.length === "1 minute"
                      ? "Start with two minutes"
                      : "Start"
                    : "Open Today"}
                </Button>
                <Button onClick={() => close()}>That is enough</Button>
                <Button onClick={() => open("review")}>See what was set</Button>
                {next && <Button onClick={() => begin(next)}>Continue to {next}</Button>}
              </>
            )}
            {page === "review" && (
              <>
                <p>
                  These are your saved choices. Connections, sharing and skills need a separate yes.
                </p>
                <Button className="primary" onClick={() => window.print()}>
                  Print
                </Button>
                {questions
                  .filter(([, k]) => k in a && (k !== "small" || divisible(a.task)))
                  .map(([, k, label]) => (
                    <div key={k} className={styles.line}>
                      <strong>{label}</strong>
                      <p dir="auto">{a[k] ?? (standard[k] || "Nothing added")}</p>
                      {k === "tone" && (
                        <p>
                          Coach intensity · {String(settings(k, a[k] ?? null)["AI-ALL-TONE"])} of 10
                        </p>
                      )}
                      {k === "first" && <p>{sample(k, a[k] ?? "")}</p>}
                      {k === "skills" && a.skills && a.skills !== "Not now" && (
                        <Button
                          onClick={() => {
                            close();
                            linked.open(a.skills!);
                          }}
                        >
                          Open Coaching skills
                        </Button>
                      )}
                      {k === "connect" && a.connect && a.connect !== "Nothing" && (
                        <Button
                          onClick={() => {
                            close();
                            go(a.connect === "My own AI key" ? "aiKeys" : "integrations");
                          }}
                        >
                          Open connections
                        </Button>
                      )}
                      <div className={styles.row}>
                        <Button
                          aria-label={"Change " + label}
                          onClick={() => open("edit", k, a[k] ?? standard[k])}
                        >
                          Change
                        </Button>
                        {a[k] && (
                          <Button
                            aria-label={"Remove " + label}
                            onClick={() =>
                              save(answer(sheet, k, null), () => open("review"), sheet)
                            }
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                {next && <Button onClick={() => begin(next)}>Continue to {next}</Button>}
                {hasTour && (
                  <Button
                    onClick={() => {
                      close();
                      guide.tour();
                    }}
                  >
                    Open the welcome tour
                  </Button>
                )}
              </>
            )}
          </>
        )}
        {!warning && (
          <>
            {error && <p role="alert">{error}</p>}
            {((!saved && error) || stale) && (
              <Button onClick={() => void load()}>Open latest answers</Button>
            )}
            {(stale || (error && editing)) && (
              <Button onClick={() => close()}>Leave without saving</Button>
            )}
            {undo && !stale && !help && (
              <Button
                onClick={() =>
                  save(undo, () => (page === "review" ? open("review") : open(...nextPage(undo))))
                }
              >
                Undo
              </Button>
            )}
            {!stale && page !== "choose" && (
              <Button className="link" onClick={pause}>
                {editing ? "Stop here" : "Close"}
              </Button>
            )}
            {!saved && error && <Button onClick={() => close()}>Close</Button>}
          </>
        )}
        {busy && <output>One moment…</output>}
      </fieldset>
    </dialog>
  );
}
