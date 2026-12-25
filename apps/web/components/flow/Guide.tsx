"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Character } from "../guide/Character";
import { Input } from "../ui/input";
import { picture, prefix } from "../../lib/guide/picture";
import { Changes, gap, shareLimit } from "../../lib/guide/watch";
import { guideCopy } from "../../lib/i18n";
import { useVoice } from "../../lib/guide/voice";
import { Button, Field, useFlow } from "./ui";

type Answer = { sees: string; step: string | null; finished: boolean; sensitive?: boolean };
type Session = {
  controller: AbortController;
  changes?: Changes;
  count: number;
  next: number;
  pending?: boolean;
  queued?: number;
  paused?: boolean;
  stream?: MediaStream;
  video?: HTMLVideoElement;
};
function release(active: Session) {
  active.controller.abort();
  window.clearTimeout(active.queued);
  for (const track of active.stream?.getTracks() ?? []) track.stop();
  if (active.video) active.video.srcObject = null;
}

async function request(body: object, signal: AbortSignal) {
  const result = await fetch("/api/flow/guide", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  }).catch(() => {
    throw Error("offline");
  });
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
  const [available, setAvailable] = useState<boolean>();
  const [fake, setFake] = useState(false);
  const [retry, setRetry] = useState(false);
  const current = useRef<string | null>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  const [desktop, setDesktop] = useState(false);
  const [goal, setGoal] = useState("");
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const [message, setMessage] = useState("");
  const session = useRef<Session | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const done = useRef<string[]>([]);
  const changeGoal = (text: string) => {
    done.current = [];
    current.current = null;
    setGoal(text);
    setAnswer(undefined);
    setMessage("");
  };
  const voice = useVoice(changeGoal);
  const stopVoice = voice.stop;

  const stop = useCallback(() => {
    const active = session.current;
    session.current = null;
    if (active) release(active);
    done.current = [];
    current.current = null;
    setRetry(false);
    stopVoice();
    setSharing(false);
    setBusy(false);
    setAnswer(undefined);
    setMessage("");
  }, [stopVoice]);

  useEffect(() => {
    if (sharing) {
      restore.current = true;
      stopButton.current?.focus();
    } else if (restore.current && !busy) {
      restore.current = false;
      shareButton.current?.focus();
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
    request({ op: "settings" }, signal).then(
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
    const leave = () => {
      stop();
      setGoal("");
      done.current = [];
    };
    window.addEventListener("pagehide", leave);
    return () => {
      controller.abort();
      window.removeEventListener("pagehide", leave);
      stop();
    };
  }, [stop]);

  function start() {
    const active: Session = { controller: new AbortController(), count: 0, next: 0 };
    session.current = active;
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
    active.paused = true;
    setBusy(false);
    if (limit) stop();
    else if (!active.stream) session.current = null;
    setRetry(!!active.stream && !limit);
    setMessage(text);
  }

  async function look(active: Session, data: string) {
    if (active !== session.current) return;
    setBusy(true);
    setMessage("");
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
        active.controller.signal
      );
      if (active !== session.current) return;
      current.current = reply.step;
      setAnswer(reply);
      setBusy(false);
      if (!active.stream) session.current = null;
      active.paused = false;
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

  function frame(active: Session, manual = false) {
    if (
      active !== session.current ||
      !active.video ||
      !active.changes ||
      active.pending ||
      active.queued
    )
      return;
    const wait = active.next - performance.now();
    if (manual && wait > 0) {
      setMessage("I’ll look again in a moment.");
      active.queued = window.setTimeout(() => {
        active.queued = undefined;
        frame(active, true);
      }, Math.ceil(wait));
      return;
    }
    if (!manual && active.paused) return;
    try {
      if (!manual && (!active.changes.sample(active.video) || wait > 0)) return;
      active.changes.sample(active.video, true);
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
      active.changes = new Changes();
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (active !== session.current) return;
      frame(active, true);
      const id = window.setInterval(() => frame(active), 500);
      signal.addEventListener("abort", () => window.clearInterval(id), { once: true });
    } catch {
      if (active !== session.current) return;
      stop();
      setMessage("Sharing stopped. You can send a picture instead.");
    }
  }

  async function send(image?: File, confirmed = false) {
    if (!image || !goal.trim() || session.current) return;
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
  const warning = answer?.sensitive ? guideCopy[lang].warning : "";
  const say = voice.say;
  useEffect(() => {
    if (answer)
      say(
        [answer.step ? answer.sees + "." : answer.sees, answer.step, warning]
          .filter(Boolean)
          .join(" ")
      );
  }, [answer, say, warning]);
  const locked = sharing || busy;
  const disabled = !goal.trim() || voice.listening || locked;
  const pose = voice.listening
    ? "Listening"
    : busy && !answer
      ? "Thinking"
      : voice.speaking
        ? "Speaking"
        : "Resting";
  return (
    <div className="guide">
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
              <Button ref={stopButton} onClick={stop}>
                Stop sharing
              </Button>
            </div>
          )}
          <div className="guide-scene">
            <Character pose={pose} />
            <div aria-live="polite">
              {answer ? (
                <>
                  <p dir="auto">{answer.sees}</p>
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
            label="What do you want to do?"
            aria-describedby="guide-hint"
            value={goal}
            maxLength={2000}
            autoComplete="off"
            disabled={locked || voice.listening}
            onChange={(event) => {
              voice.stop();
              changeGoal(event.target.value);
            }}
          />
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
              ? "I look when sharing starts, after a change settles or when you press Done, next. Up to 60 pictures, 10 seconds apart."
              : "Window sharing isn’t available here. Send a picture from your camera or files."}
          </p>
          <p>I look once per picture you send. I can’t control your device or save pictures.</p>
          <div className="guide-row">
            {sharing ? (
              <Button
                className="primary"
                disabled={busy}
                onClick={() => {
                  if (session.current) {
                    if (!retry) confirm();
                    frame(session.current, true);
                  }
                }}
              >
                {retry ? "Try again" : "Done, next"}
              </Button>
            ) : busy ? (
              <Button onClick={stop}>Stop</Button>
            ) : (
              <>
                {desktop && (
                  <Button className="primary" ref={shareButton} disabled={disabled} onClick={share}>
                    Share a window
                  </Button>
                )}
                <Button
                  className={desktop ? undefined : "primary"}
                  disabled={disabled}
                  onClick={() => file.current?.click()}
                >
                  {answer?.step ? "Done, next" : "Send a picture"}
                </Button>
                {!desktop && (
                  <Button disabled={disabled} onClick={() => camera.current?.click()}>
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
          {fake && <small>Test guide · I can only read the sample registration form.</small>}
        </>
      )}
    </div>
  );
}
