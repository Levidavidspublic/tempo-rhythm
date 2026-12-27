"use client";

import { type ComponentType, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { conversationRoute, concern } from "../../lib/ai/crisis";
import { AnswerText, Help, useHelpGate } from "../coach-crisis/Help";
import { Area, Button } from "../flow/ui";
import { listen, type PauseTalk } from "./listen";
import { frame, type Minutes, question } from "./pause";
import "./pause.css";

export interface PauseProps {
  ownerKey: string;
  earlier: readonly string[];
  talk?: PauseTalk;
  Frame: ComponentType<{ children: ReactNode; onClose(): void }>;
  messageIcon?: ReactNode;
  returnFocus: HTMLElement;
  onClose(): void;
}

export function Pause(props: PauseProps) {
  return <Session key={props.ownerKey} {...props} />;
}

function focusHeading(node: HTMLHeadingElement | null) {
  node?.focus();
}

function Session({ Frame, messageIcon, returnFocus, onClose, talk, earlier }: PauseProps) {
  const [mode, choose] = useState<"choose" | "mind" | Minutes>("choose");

  function close() {
    onClose();
    queueMicrotask(() => {
      if (returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    });
  }

  return (
    <Frame onClose={close}>
      {mode === "mind" ? (
        <Mind talk={talk} earlier={earlier} close={close} />
      ) : (
        <>
          {mode === "choose" ? (
            <section className="pause-options">
              <h1 ref={focusHeading} tabIndex={-1}>How long would you like?</h1>
              {([1, 2, 3] as const).map(minutes => (
                <Button key={minutes} onClick={() => choose(minutes)}>
                  {minutes} {minutes === 1 ? "minute" : "minutes"}
                </Button>
              ))}
            </section>
          ) : (
            <Breath minutes={mode} />
          )}
          <div className="pause-actions">
            <Button className="primary" onClick={close}>Back to where I was</Button>
            <Button className="soft" onClick={() => choose("mind")}>
              {messageIcon}Something is on my mind
            </Button>
          </div>
        </>
      )}
    </Frame>
  );
}

function Breath({ minutes }: { minutes: Minutes }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [elapsed, setElapsed] = useState(0);
  useLayoutEffect(() => {
    heading.current?.focus();
    const start = performance.now();
    let timer: number;
    function tick() {
      const ms = performance.now() - start;
      setElapsed(ms);
      if (ms < minutes * 60000) timer = window.setTimeout(tick, 1000 - ms % 1000);
    }
    timer = window.setTimeout(tick, 1000);
    return () => window.clearTimeout(timer);
  }, [minutes]);
  const { cue, remaining } = frame(minutes, elapsed);
  const duration = ["One minute", "Two minutes", "Three minutes"][minutes - 1];
  return (
    <>
      <div className="pause-breath">
        <span /><span /><span />
        <h1 ref={heading} tabIndex={-1} aria-live="polite">{cue}</h1>
      </div>
      <p className="pause-time">
        <span role="timer">{elapsed < 1000 ? duration : remaining}</span>. Sound is off.
      </p>
    </>
  );
}

type MindProps = Pick<PauseProps, "talk" | "earlier"> & { close(): void };

function Mind({ talk, earlier, close }: MindProps) {
  const [index, setIndex] = useState(0);
  const [draft, write] = useState("");
  const [history, rememberTurn] = useState(() => earlier.slice(-3));
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const cancel = useRef<() => void>(() => {});
  const field = useRef<HTMLTextAreaElement>(null);
  const gate = useHelpGate();
  const [spoken, setSpoken] = useState("");
  // A typed prefix must not mask a short spoken follow-up.
  const source = spoken && concern(spoken, history) === "clear" ? spoken : draft;
  const warning = gate.read(source, history, spoken || undefined);
  const fixed = warning ? undefined : conversationRoute(draft, history).own
    ?? (spoken ? conversationRoute(spoken, history).own : undefined);

  useLayoutEffect(() => {
    if (!spoken) return;
    const phone = field.current?.closest("section")?.querySelector<HTMLAnchorElement>('[role="alert"] a');
    (phone ?? field.current)?.focus();
  }, [spoken]);

  // Read the selection before the browser collapses it on paste or typing.
  const replacing = useRef(false);
  const deleting = useRef<string | null>(null);
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    function beforeInput() {
      replacing.current = input?.selectionStart === 0 && input.selectionEnd === input.value.length;
    }
    input.addEventListener("beforeinput", beforeInput);
    return () => input.removeEventListener("beforeinput", beforeInput);
  }, []);

  function edit(value: string, event: InputEvent) {
    // A run of backspaces is one edit. Never route a later turn against a
    // fragment exposed while deleting, or a prefix of a word still being typed.
    const previous = deleting.current ?? source;
    const replaced = !value || replacing.current || event.data === value;
    replacing.current = false;
    deleting.current = !replaced && event.inputType?.startsWith("delete") ? previous : null;
    if (replaced && previous.trim() && !value.startsWith(previous)) {
      if (concern(previous) === "clear") {
        rememberTurn([...history.slice(-2), previous]);
      } else if (conversationRoute(previous, []).own) {
        const urgent = history.find(line => concern(line) === "clear");
        rememberTurn(urgent ? [urgent, previous] : [...history.slice(-2), previous]);
      }
    }
    gate.reset();
    setSpoken("");
    write(value);
  }
  const prompt = question[index];
  useLayoutEffect(() => {
    if (!talk) return;
    function hide() {
      if (document.hidden) {
        cancel.current();
        setListening(false);
      }
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      cancel.current();
      setListening(false);
    };
  }, [talk]);

  function stop() {
    cancel.current();
    setListening(false);
  }
  function start() {
    if (!talk) return;
    setNotice("");
    setListening(true);
    cancel.current = listen(talk, text => {
      setListening(false);
      if (!text?.trim()) {
        setNotice("Talk is unavailable. You can type instead.");
        return;
      }
      gate.reset();
      deleting.current = null;
      setSpoken(text);
      write(draft ? `${draft} ${text}` : text);
    });
  }
  function next(answer?: string) {
    stop();
    gate.reset();
    deleting.current = null;
    if (answer) rememberTurn([...history.slice(-2), answer]);
    setSpoken("");
    write("");
    setNotice("");
    setIndex(index + 1);
  }
  return (
    <section className="pause-options">
      <h1 key={index} ref={focusHeading} tabIndex={-1}>{prompt?.title ?? "Take your time."}</h1>
      {prompt && (
        <>
          <Area ref={field} label="Your words" rows={2} maxLength={8000} value={draft} onChange={event => {
            stop();
            setNotice("");
            edit(event.target.value, event.nativeEvent as InputEvent);
          }} />
          {warning ? (
            <Help typing hint={warning.hint} close={warning.hint ? () => {
              gate.close(warning);
              field.current?.focus();
            } : undefined} />
          ) : fixed ? (
            <output><AnswerText text={fixed} /></output>
          ) : (
            <>
              {talk && !spoken && <Button onClick={listening ? stop : start}>{listening ? "Stop" : "Talk"}</Button>}
              {notice && <output>{notice}</output>}
              {draft.trim() ? (
                <Button className="primary" onClick={() => next(draft)}>Next</Button>
              ) : prompt.choices.map(choice => (
                <Button key={choice} onClick={choice === "Go back to my step" ? close : () => next(choice)}>{choice}</Button>
              ))}
              <Button onClick={() => next()}>Skip</Button>
            </>
          )}
        </>
      )}
      <Button onClick={close}>Back to where I was</Button>
    </section>
  );
}
