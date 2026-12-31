"use client";

import { useContext, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Drafts } from "../../flow/Pages";
import { useDay } from "../../flow/Plan";
import { Button, useFlow } from "../../flow/ui";
import {
  type Book,
  type Command,
  type Snapshot,
  type Stamp,
  type Kind,
  kinds,
  names,
  ids,
} from "../../../lib/parts/play/book";
import {
  active,
  award,
  elapsed,
  quests,
  trail,
  type Life,
} from "../../../lib/parts/play/trail";
import { request } from "../../../lib/parts/play/client";
import {
  chime,
  hidden,
  hideToday,
  hint,
  silent,
  type AudioChoice,
} from "../../../lib/parts/play/device";
import { Album, Word, wordKey } from "./Album";
import { earned } from "./Events";
import { Choices } from "./Settings";
import { Mark, Print, stopName } from "./Print";
import "./play.css";

export default function Play({ audio = silent }: { audio?: AudioChoice }) {
  const { uid } = useFlow();
  const [attempt, retry] = useState(0);
  return (
    <div className="play-page">
      <BookPage key={uid + ":" + attempt} audio={audio} retry={() => retry((n) => n + 1)} />
    </div>
  );
}

function BookPage({ audio, retry }: { audio: AudioChoice; retry: () => void }) {
  const { rows, day, cal, run, tick, go, mock, failure, reload, uid, device } = useFlow();
  const drafts = useContext(Drafts);
  const { state, isSmall } = useDay(day);
  // The same rule as on Today. Until the day has answered, nothing is collected or celebrated.
  const hard = state?.plan.date !== day || isSmall || (state.plan.mood ?? 3) <= 2;
  const [snap, set] = useState<Snapshot>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);

  const [index, choose] = useState(0);
  const [editing, edit] = useState<Stamp>();
  const [quiet, mute] = useState(false);
  const [message, note] = useState("");
  const [celebrate, show] = useState<Stamp>();
  const [undo, remember] = useState<Book>();
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = () => requestAnimationFrame(() => heading.current?.focus());
  const life = useMemo<Life>(
    () => ({
      tasks: rows.tasks,
      habits: rows.habits,
      checks: rows.habit_check_ins,
      focus: rows.focus_blocks,
      date: cal.date,
      day,
    }),
    [rows, day, cal]
  );

  useEffect(() => {
    if (mock) return;
    let live = true;
    const hide = () => mute(true);
    mute(hidden());
    window.addEventListener("tempo:quiet-page", hide);
    request({ op: "read" }, uid).then(
      (value) => {
        if (live) {
          set(value);
          if (value.data.settings.on && value.data.settings.stamps)
            edit(
              active(value.data).find((s) => drafts?.pages.get(wordKey(s))?.inline === "editing")
            );
          mute(hidden() || value.data.quiet === day);
        }
      },
      (e) => {
        if (live) fail(e.message);
      }
    );
    return () => {
      live = false;
      window.removeEventListener("tempo:quiet-page", hide);
    };
  }, [uid, mock, day, drafts]);

  async function write(cmd: Command, after?: () => void) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    try {
      const result = await request(cmd, uid);
      const b = result.data;
      const last = active(b).at(-1);
      const added = !hard && !hidden() && b.rest !== day && snap && active(b).length > active(snap.data).length;
      hint(uid, b.settings.on && b.settings.today);
      set(result);
      fail("");
      if (added && last && b.settings.sound) {
        try {
          chime(audio);
        } catch {
          /* Optional sound cannot fail a save. */
        }
      }
      show(added && b.settings.party ? last : undefined);
      remember(undefined);
      after?.();
    } catch (e) {
      fail(e instanceof Error ? e.message : "read");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function save(data: Book, after?: () => void) {
    if (snap) void write({ op: "save", version: snap.version, data }, after);
  }

  const sync = useEffectEvent(save);
  useEffect(() => {
    if (!snap || busy || error || failure || quiet || hard || hidden() || editing) return;
    const b = snap.data;
    if (trail(b, day).away) return;
    let next = earned(b, life);
    if (b.lastVisit !== day) {
      const weekly = b.settings.remind && elapsed(day, b.lastMessage ?? b.started) >= 7;
      note(
        elapsed(day, b.lastVisit) >= 30
          ? "Good that you are here."
          : weekly
            ? "Your journey is here when you want it."
            : ""
      );
      next = { ...next, lastVisit: day, lastMessage: weekly ? day : b.lastMessage };
    }
    if (next !== b) sync(next);
  }, [snap, life, day, quiet, hard, busy, error, failure, editing]);

  if (mock || error === "access") return <p role="alert">This page needs an approved account.</p>;
  if (editing && snap)
    return (
      <>
        {error && <p role="alert">Your word is still here. The save could not be confirmed.</p>}
        <Word
          b={snap.data}
          stamp={editing}
          busy={busy}
          save={save}
          close={() => {
            edit(undefined);
            focus();
          }}
        />
      </>
    );
  if (error || failure)
    return (
      <>
        <p role="alert">We couldn’t check your saved page. Load it again before making changes.</p>
        <Button
          onClick={() => {
            set(undefined);
            fail("");
            retry();
            reload?.();
          }}
        >
          Load again
        </Button>
      </>
    );
  if (!snap) return <output>Opening your page…</output>;
  const b = snap.data,
    s = b.settings;
  const { all, today, stop, away, position, review } = trail(b, day);
  const leave = () => go("today");

  if (quiet || hard || b.quiet === day) return <Button onClick={leave}>Back to Today</Button>;
  const toggle = () =>
    save(
      {
        ...b,
        settings: { ...s, on: !s.on },
        started: b.started ?? day,
        since: Date.now(),
        lastVisit: day,
      },
      focus
    );
  if (away)
    return (
      <>
        <h2 ref={heading} tabIndex={-1}>
          Play is off
        </h2>
        <p>
          Turn small steps into a quiet journey. You choose what counts. You can stop at any time.
        </p>
        <div className="play-row">
          <Button name={ids.on} className="primary" disabled={busy} onClick={toggle}>
            Turn on Play
          </Button>
          <Button onClick={leave}>Back to Today</Button>
        </div>
      </>
    );
  const list = quests(life);
  const task = list.length ? list[index % list.length] : undefined;
  const stepId = task ? "step:" + task._id : "step:" + day;
  const has = (id: string) => b.stamps.some((st) => st.id === id);
  function add(kind: Kind, id: string) {
    const next = award(b, { kind, id, day });
    if (next !== b)
      save(next, () => {
        remember(b);
        focus();
      });
  }
  const done = position === 30 && s.road !== "No journey";
  const finish = (keep: boolean) =>
    save({ ...b, pages: keep ? [...b.pages, s.road] : b.pages, start: all.length }, () => {
      remember(b);
      focus();
    });
  return (
    <fieldset disabled={busy} aria-busy={busy} className="play-content">
      {message && <output>{message}</output>}
      <header className="play-intro">
        <h2 tabIndex={-1} ref={heading}>
          Your road
        </h2>
        <p aria-live="polite">
          {s.road === "No journey"
            ? "At your pace."
            : "You are at " + stopName(s.road, position) + "."}{" "}
          A pause takes nothing away.
          {s.numbers && s.road !== "No journey" && " " + position + " of 30 stops"}
        </p>
        {!stop && s.count.includes("rest") && (
          <Button
            onClick={() =>
              save({ ...b, rest: day }, () => remember(b))
            }
          >
            Rest today
          </Button>
        )}
      </header>
      {s.road !== "No journey" && <Print road={s.road} position={position} />}
      {s.stamps && all.length > 0 && (
        <section>
          <h3>Your stamps</h3>
          <div className="play-row">
            {all.slice(-5).map((st) => (
              <span
                key={st.id}
                className={
                  celebrate?.id === st.id && !device.reducedMotion
                    ? "play-seal play-celebrate"
                    : "play-seal"
                }
              >
                <Mark index={kinds.indexOf(st.kind)} />
                <bdi>{st.word || names[st.kind]}</bdi>
              </span>
            ))}
          </div>
        </section>
      )}
      {s.numbers && (
        <p>
          {today.length} today · {all.filter((st) => st.day.startsWith(day.slice(0, 7))).length}{" "}
          this month
        </p>
      )}
      {celebrate && <output className="sr-only">Step saved.</output>}
      {undo && (
        <Button onClick={() => save(undo, focus)}>
          {undo.stamps.length === b.stamps.length ? "Undo change" : "Undo step"}
        </Button>
      )}
      {review ? (
        <>
          <p>Does this help you?</p>
          <div className="play-row">
            <Button onClick={() => save({ ...b, asked: true })}>Yes</Button>
            <Button
              onClick={() =>
                save({
                  ...b,
                  asked: true,
                  settings: {
                    ...s,
                    stop: 3,
                    party: false,
                    remind: false,
                    sound: false,
                    numbers: false,
                  },
                })
              }
            >
              Less
            </Button>
            <Button onClick={() => save({ ...b, asked: true, settings: { ...s, on: false } })}>
              Switch it off
            </Button>
          </div>
        </>
      ) : done ? (
        <>
          <p>
            Your whole picture is ready. Keep it to print later, or let it go. Choose any road in
            settings.
          </p>
          <div className="play-row">
            <Button className="primary" onClick={() => finish(true)}>
              Keep page
            </Button>
            <Button onClick={() => finish(false)}>Let it go</Button>
          </div>
        </>
      ) : stop ? (
        <>
          <output>
            {b.rest === day
              ? "Today is for rest."
              : "That’s plenty for today. Your tasks are still here."}
          </output>
          <Button className="primary" onClick={leave}>
            Back to Today
          </Button>
        </>
      ) : (
        <>
          {task && (s.count.includes("step") || s.count.includes("done")) && (
            <>
              <p>One small quest</p>
              <strong dir="auto">{task.title}</strong>
            </>
          )}
          <div className="play-row">
            {s.count.includes("step") && !has(stepId) && (
              <Button className="primary" onClick={() => add("step", stepId)}>
                I took a first step
              </Button>
            )}
            {task && s.count.includes("done") && (
              <Button
                className={!s.count.includes("step") || has(stepId) ? "primary" : undefined}
                onClick={() => run(() => tick(task))}
              >
                Mark task done
              </Button>
            )}
            {list.length > 1 && (s.count.includes("step") || s.count.includes("done")) && (
              <Button onClick={() => choose(index + 1)}>Another task</Button>
            )}
          </div>
          {!task && <p>No open quests. You can rest here.</p>}
          <div className="play-row">
            {s.count.includes("pause") && !has("pause:" + day) && (
              <>
                <Button onClick={() => add("pause", "pause:" + day)}>I took a pause</Button>
                <Button onClick={() => add("pause", "pause:" + day)}>I stopped early</Button>
              </>
            )}
            {s.count.includes("help") && !has("help:" + day) && (
              <Button onClick={() => add("help", "help:" + day)}>I asked for help</Button>
            )}
            {s.count.includes("smaller") && !has("smaller:" + day) && (
              <Button onClick={() => add("smaller", "smaller:" + day)}>
                I made my list smaller
              </Button>
            )}
          </div>
        </>
      )}
      {s.stamps && (
        <details>
          <summary>What can I collect?</summary>
          <p>
            Each choice gives the same small stamp. Focus and habits come from Tracking and Habits.
          </p>
          {s.count.map((k) => (
            <p className="play-row" key={k}>
              <Mark index={kinds.indexOf(k)} />
              {names[k]}
            </p>
          ))}
        </details>
      )}
      <Album
        b={b}
        save={(next) => save(next, () => remember(b))}
        edit={(st) => {
          edit(st);
          show(undefined);
        }}
      />
      <Choices
        b={b}
        save={(next) => save(next, () => remember(b))}
        day={day}
        reset={() =>
          void write({ op: "reset", version: snap.version }, () => {
            if (drafts) {
              for (const key of drafts.pages.keys())
                if (key.startsWith("play:word:")) drafts.pages.delete(key);
              drafts.flush();
            }
            focus();
          })
        }
      />
      <div className="play-row">
        <Button
          onClick={() => {
            hideToday();
            save({ ...b, quiet: day });
          }}
        >
          Today is hard
        </Button>
        <Button onClick={toggle}>Turn off Play</Button>
      </div>
    </fieldset>
  );
}
