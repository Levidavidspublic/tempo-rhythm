"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnswerText, Help, ReplyHelp, useHelpGate } from "../coach-crisis/Help";
import { HelpDoor } from "../coach-crisis/HelpDoor";
import { Character } from "../guide/Character";
import { Input } from "../ui/input";
import { picture, prefix } from "../../lib/guide/picture";
import { guideCopy } from "../../lib/i18n";
import { checkRefusal, openPerson, personHeader } from "../../lib/insforge/flow/operations";
import { useVoice } from "../../lib/guide/voice";
import { usePlannerText } from "./Pages";
import { TooLong } from "./TooLong";
import { Button, Field, useFlow } from "./ui";

const PictureHelp = process.env.NEXT_PUBLIC_TEMPO_PART_SCREEN === "1"
  ? lazy(() => import("../parts/screen/Screen"))
  : null;

const gap = 10_000;
const shareLimit = 60;
const goalLimit = 2000;

type Answer =
  | { sees: string; step: string | null; finished: boolean }
  | { own: string; step: null; finished: false };
type Session = {
  controller: AbortController;
  count: number;
  next: number;
  pending?: boolean;
  queued?: number;
  stream?: MediaStream;
  video?: HTMLVideoElement;
};
function release(active: Session) {
  active.controller.abort();
  window.clearTimeout(active.queued);
  for (const track of active.stream?.getTracks() ?? []) track.stop();
  if (active.video) active.video.srcObject = null;
}

async function request(body: object, signal: AbortSignal, person?: string) {
  const result = await fetch("/api/flow/guide", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1", ...personHeader(person) },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  }).catch(() => {
    throw Error("offline");
  });
  if (result.status === 403) checkRefusal(403, person, (await result.json().catch(() => null))?.help);
  if (result.status === 429) throw Error("limit");
  if (result.status === 503 && (await result.json().catch(() => null))?.error === "unconfirmed")
    throw Error("unclear");
  if (!result.ok) throw Error(result.status === 400 || result.status === 413 ? "picture" : "busy");
  return result.json();
}

export function Guide() {
  const { uid } = useFlow();
  return <SessionGuide key={uid} />;
}

function SessionGuide() {
  const [pictureHelp, openPicture] = useState(false);
  const [person] = useState(openPerson);
  const [available, setAvailable] = useState<boolean>();
  const [fake, setFake] = useState(false);
  const [retry, setRetry] = useState(false);
  const current = useRef<string | null>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const pressed = useRef<string | null>(null);
  const restore = useRef(false);
  const [desktop, setDesktop] = useState(false);
  // The words stay in this tab for this person. A reload brings them back and sends nothing.
  const draft = usePlannerText("guide:" + useFlow().uid);
  const goal = draft.title.value;
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const [message, setMessage] = useState("");
  const session = useRef<Session | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const done = useRef<string[]>([]);
  const warned = useRef(false);
  const [failure, setFailure] = useState(false);
  const gate = useHelpGate();
  const field = useRef<HTMLInputElement>(null);
  const worried = gate.read(goal);
  const [panel, setPanel] = useState<"typing" | "closed" | "blocked">("typing");
  function blocked() {
    if (!worried) return goal.length > goalLimit;
    setPanel("blocked");
    return true;
  }
  function closeHelp() {
    gate.close(worried);
    setPanel("closed");
    field.current?.focus();
  }
  const changeGoal = (text: string) => {
    gate.reset();
    setPanel("typing");
    setFailure(false);
    done.current = [];
    current.current = null;
    warned.current = false;
    draft.write(text, "");
    setAnswer(undefined);
    setMessage("");
  };
  const voice = useVoice(changeGoal);
  const stopVoice = voice.stop;

  const stop = useCallback(() => {
    const active = session.current;
    session.current = null;
    pressed.current = null;
    setFailure(false);
    if (active) release(active);
    done.current = [];
    current.current = null;
    warned.current = false;
    setRetry(false);
    stopVoice();
    setSharing(false);
    setBusy(false);
    setAnswer(undefined);
    setMessage("");
  }, [stopVoice]);

  useEffect(() => {
    const focus = document.activeElement;
    const canRestore = focus === document.body || focus === scene.current;
    if (sharing && !restore.current) {
      restore.current = true;
      stopButton.current?.focus();
    } else if (!sharing && restore.current && !busy) {
      restore.current = false;
      pressed.current = null;
      if (canRestore) shareButton.current?.focus();
    } else if (pressed.current) {
      const back = Array.from(actions.current?.querySelectorAll("button") ?? []).find(
        (button) => button.textContent === pressed.current && !button.disabled
      );
      if (canRestore) (back ?? scene.current)?.focus();
      if (!busy) pressed.current = null;
    }
  }, [sharing, busy]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setDesktop(
      !!navigator.mediaDevices?.getDisplayMedia &&
        !matchMedia("(max-width: 640px)").matches &&
        !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
    );
    request({ op: "settings" }, signal, person).then(
      (result) => {
        if (!signal.aborted) {
          setAvailable(result.available === true);
          setFake(result.fake === true);
        }
      },
      () => {
        if (!signal.aborted) setAvailable(false);
      }
    );
    window.addEventListener("pagehide", stop);
    return () => {
      controller.abort();
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [stop, person]);

  function start() {
    const active: Session = { controller: new AbortController(), count: 0, next: 0 };
    session.current = active;
    setFailure(false);
    setMessage("");
    setBusy(true);
    return active;
  }

  function refuse(active: Session, error: unknown) {
    if (active !== session.current) return;
    const reason = error instanceof Error ? error.message : "";
    const limit = reason === "limit";
    const text = limit
      ? "Today’s limit is reached. Try again tomorrow."
      : reason === "offline"
        ? "The connection was lost. Try again when you’re online."
        : reason === "busy"
          ? "The service is busy. Try again soon."
          : reason === "unclear"
            ? "I got no clear step. Try again."
            : "I couldn’t read that. Try another picture.";
    setBusy(false);
    if (limit) stop();
    else if (!active.stream) session.current = null;
    setRetry(!!active.stream && !limit);
    setFailure(true);
    setMessage(text);
  }

  async function look(active: Session, data: string) {
    if (active !== session.current) return;
    setBusy(true);
    setMessage("");
    setFailure(false);
    active.pending = true;
    active.next = performance.now() + gap;
    active.count++;
    try {
      const reply: Answer = await request(
        {
          op: "step",
          ask: goal,
          done: done.current,
          current: current.current,
          picture: {
            type: data.startsWith(prefix) ? "image/png" : "image/jpeg",
            data: data.slice(data.indexOf(",") + 1),
          },
        },
        active.controller.signal,
        person
      );
      if (active !== session.current) return;
      current.current = reply.step;
      setAnswer(reply);
      setBusy(false);
      if (!active.stream) session.current = null;
      setRetry(false);
    } catch (error) {
      refuse(active, error);
    } finally {
      active.pending = false;
      if (active === session.current && active.stream && active.count >= shareLimit) {
        release(active);
        session.current = null;
        setSharing(false);
        setRetry(false);
        setMessage("I stopped looking after 60 pictures. Start a new share to continue.");
      }
    }
  }

  function again(button: HTMLButtonElement, confirmed = false) {
    pressed.current = button.textContent;
    frame(session.current, confirmed);
  }

  function frame(active: Session | null, confirmed = false) {
    if (!active?.video || active !== session.current || active.pending) return;
    if (confirmed) confirm();
    if (active.queued) return;
    const wait = active.next - performance.now();
    if (wait > 0) {
      setMessage("I’ll look again in a moment.");
      active.queued = window.setTimeout(() => {
        active.queued = undefined;
        frame(active);
      }, Math.ceil(wait));
      return;
    }
    try {
      void look(active, picture(active.video));
    } catch (error) {
      refuse(active, error);
    }
  }

  function confirm() {
    if (current.current) {
      done.current = [...done.current, current.current].slice(-20);
      current.current = null;
    }
  }

  async function share() {
    if (blocked()) return;
    pressed.current = null;
    const active = start();
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (active !== session.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      active.stream = stream;
      const { signal } = active.controller;
      const tracks = stream.getTracks();
      for (const track of tracks) track.addEventListener("ended", stop, { signal });
      if (!stream.getVideoTracks().length || tracks.some((track) => track.readyState === "ended"))
        return stop();
      setSharing(true);
      const video = document.createElement("video");
      active.video = video;
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (active !== session.current) return;
      warned.current = false;
      frame(active);
    } catch {
      if (active !== session.current) return;
      stop();
      setMessage("Sharing stopped. You can send a picture instead.");
    }
  }

  async function send(image?: File, confirmed = false) {
    if (!image || !goal.trim() || session.current || voice.listening || blocked()) return;
    const active = start();
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(image.type) ||
        image.size > 20 * 1024 * 1024
      )
        throw Error();
      const bitmap = await createImageBitmap(image);
      if (confirmed && session.current === active) confirm();
      try {
        if (session.current === active) void look(active, picture(bitmap));
      } finally {
        bitmap.close();
      }
    } catch (error) {
      refuse(active, error);
    }
  }

  const lang = /^[^\p{L}]*[\u0590-\u05ff]/u.test(goal) ? "he" : "en";
  const own = answer && "own" in answer ? answer.own : undefined;
  const warning = answer?.step ? guideCopy[lang].warning : "";
  const say = voice.say;
  useEffect(() => {
    if (!answer || !voice.enabled) return;
    const line =
      "own" in answer ? answer.own : answer.step ? `${answer.sees}. ${answer.step}` : answer.sees;
    const remind = warning && !warned.current;
    if (remind) warned.current = true;
    say(remind ? `${line} ${warning}` : line, goal);
  }, [answer, goal, say, voice.enabled, warning]);
  const locked = sharing || busy;
  const waiting = "Wait for the answer.";
  const reason = voice.listening
    ? "Stop listening first."
    : !goal.trim()
      ? "Write what you want to do first."
      : goal.length > goalLimit && !worried
        ? "Shorten your goal first."
        : undefined;
  const disabled = !!reason;
  function pick(button: HTMLButtonElement, input: HTMLInputElement | null) {
    if (blocked()) return;
    pressed.current = button.textContent;
    input?.click();
  }
  const pose = voice.listening
    ? "Listening"
    : busy && !answer
      ? "Thinking"
      : voice.speaking
        ? "Speaking"
        : "Resting";
  if (PictureHelp && pictureHelp && !worried) return (
    <>
      <Button onClick={() => openPicture(false)}>Back to Guide</Button>
      <Suspense fallback={<p>Opening screen help…</p>}><PictureHelp /></Suspense>
    </>
  );
  return (
    <div className="guide">
      {PictureHelp && !locked && !worried && !voice.listening && (
        <Button onClick={() => { voice.stop(); openPicture(true); }}>Show Tempo my screen</Button>
      )}
      {available === false && (
        <>
          <strong>Not on yet</strong>
          <p>This model can’t read pictures here.</p>
        </>
      )}
      {available === undefined && <p>Checking what’s available…</p>}
      {available && (
        <>
          {sharing && (
            <div className="guide-share">
              <strong>Sharing a window</strong>
              <p>I see a picture of this window when sharing starts and when you ask me to look again.</p>
              <Button ref={stopButton} onClick={stop}>
                Stop sharing
              </Button>
            </div>
          )}
          <div className="guide-scene">
            <Character pose={pose} />
            <div ref={scene} tabIndex={-1} aria-live="polite">
              {answer ? (
                <>
                  {"own" in answer ? (
                    <>
                      <p dir="auto">
                        <AnswerText text={answer.own} />
                      </p>
                      <ReplyHelp text={answer.own} />
                    </>
                  ) : (
                    <p dir="auto">{answer.sees}</p>
                  )}
                  {answer.step && <h2 dir="auto">{answer.step}</h2>}
                  {warning && (
                    <strong lang={lang} dir="auto">
                      {warning}
                    </strong>
                  )}
                </>
              ) : (
                <h2>{busy ? "Looking now…" : "One step at a time"}</h2>
              )}
            </div>
          </div>
          {message && <p aria-live="polite">{message}</p>}
          {busy && answer && <p>Looking now…</p>}
          <Field
            ref={field}
            label="What do you want to do?"
            aria-describedby={locked || voice.listening ? "guide-hint guide-locked" : goal.length > goalLimit ? "guide-hint guide-long" : "guide-hint"}
            value={goal}
            autoComplete="off"
            disabled={locked || voice.listening}
            onChange={(event) => {
              voice.stop();
              changeGoal(event.target.value);
            }}
          />
          <TooLong text={goal} limit={goalLimit} id="guide-long" />
          {!locked && !voice.listening && draft.notice}
          {(locked || voice.listening) && (
            <small id="guide-locked">
              {sharing ? "Stop sharing to change your goal." : busy ? waiting : reason}
            </small>
          )}
          {worried && (
            <Help folded={panel === "closed"} line={worried.line} hint={worried.hint} close={closeHelp} typing={panel === "typing"} />
          )}
          <small id="guide-hint" lang={lang} dir="auto">
            {guideCopy[lang].hint}
          </small>
          {voice.canTalk && !locked && (
            <small>Your browser may send your voice to its maker.</small>
          )}
          <div className="guide-row">
            {voice.canTalk && !locked && (
              <Button onClick={voice.talk}>
                {voice.listening ? "Stop listening" : "Push to talk"}
              </Button>
            )}
            {voice.canSpeak && (
              <Button aria-pressed={voice.enabled} onClick={voice.toggle}>
                {voice.enabled ? "Turn voice off" : "Turn voice on"}
              </Button>
            )}
            {!voice.canTalk && !voice.canSpeak && <span>Text only in this browser.</span>}
            {voice.error && <span>You can type instead.</span>}
          </div>
          <p>
            {desktop
              ? "I look when sharing starts and when you press Done, next. To show me a new page without confirming a step, press Look again. Up to 60 pictures, 10 seconds apart."
              : "Window sharing isn’t available here. Send a picture from your camera or files."}
          </p>
          <p>I look once per picture you send. I can’t control your device or save pictures.</p>
          <div ref={actions} className="guide-row">
            {sharing ? (
              <>
                <Button
                  className="primary"
                  disabled={busy}
                  disabledReason={waiting}
                  onClick={(event) => again(event.currentTarget, !retry && !own)}
                >
                  {retry ? "Try again" : own ? "Look again" : "Done, next"}
                </Button>
                {!retry && answer?.step && (
                  <Button
                    disabled={busy}
                    disabledReason={waiting}
                    onClick={(event) => again(event.currentTarget)}
                  >
                    Look again
                  </Button>
                )}
              </>
            ) : busy ? (
              <Button onClick={stop}>Stop</Button>
            ) : (
              <>
                {desktop && (
                  <Button
                    className="primary"
                    ref={shareButton}
                    disabled={disabled}
                    disabledReason={reason}
                    onClick={share}
                  >
                    Share a window
                  </Button>
                )}
                <Button
                  className={desktop ? undefined : "primary"}
                  disabled={disabled}
                  disabledReason={reason}
                  onClick={(event) => pick(event.currentTarget, file.current)}
                >
                  {answer?.step ? "Done, next" : own ? "Look again" : "Send a picture"}
                </Button>
                {!desktop && (
                  <Button
                    disabled={disabled}
                    disabledReason={reason}
                    onClick={(event) => pick(event.currentTarget, camera.current)}
                  >
                    Use camera
                  </Button>
                )}
                {[file, camera].map((ref, i) => (
                  <Input
                    key={i}
                    hidden
                    ref={ref}
                    type="file"
                    aria-label={i ? "Camera" : "Picture file"}
                    accept="image/png,image/jpeg,image/webp"
                    capture={i ? "environment" : undefined}
                    onChange={(event) => {
                      const image = event.target.files?.[0];
                      event.target.value = "";
                      void send(image, i === 0 && !!answer?.step);
                    }}
                  />
                ))}
              </>
            )}
          </div>
          <HelpDoor failure={failure} />
          {fake && <small>Test guide · I can only read the sample registration form.</small>}
        </>
      )}
    </div>
  );
}
