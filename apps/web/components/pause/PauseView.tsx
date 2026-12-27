"use client";

import { type ComponentType, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { AnswerText, Help } from "../coach-crisis/Help";
import { Area, Button } from "../flow/ui";
import { listen, type PauseTalk } from "./listen";
import { frame, type Minutes, question, turn } from "./pause";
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

function Session({ Frame, messageIcon, returnFocus, onClose, talk, earlier }: PauseProps) {
  const [mode, choose] = useState<"choose" | "mind" | Minutes>("choose");
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [mode]);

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
              <h1 ref={heading} tabIndex={-1}>How long would you like?</h1>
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
  const heading = useRef<HTMLHeadingElement>(null);
  const result = turn(draft, history);
  const prompt = question[index];
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [index]);
  useLayoutEffect(() => {
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      cancel.current();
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
      if (text) write(text);
      else setNotice("Talk is unavailable. You can type instead.");
    });
  }
  function next(answer?: string) {
    stop();
    if (answer) rememberTurn([...history.slice(-2), answer]);
    write("");
    setNotice("");
    setIndex(index + 1);
  }
  return (
    <section className="pause-options">
      <h1 ref={heading} tabIndex={-1}>{prompt?.title ?? "Take your time."}</h1>
      {prompt && (
        <>
          <Area label="Your words" rows={2} maxLength={8000} value={draft} onChange={event => {
            stop();
            setNotice("");
            write(event.target.value);
          }} />
          {result.kind === "help" ? (
            <Help typing />
          ) : result.kind === "fixed" ? (
            <p role="status"><AnswerText text={result.text} /></p>
          ) : (
            <>
              {talk && <Button onClick={listening ? stop : start}>{listening ? "Stop" : "Talk"}</Button>}
              {notice && <p role="status">{notice}</p>}
              {draft.trim() ? (
                <Button className="primary" onClick={() => next(draft)}>Next</Button>
              ) : prompt.choices.map(choice => (
                <Button key={choice} onClick={() => next(choice)}>{choice}</Button>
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
