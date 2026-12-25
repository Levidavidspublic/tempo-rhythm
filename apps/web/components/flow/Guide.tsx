"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Character } from "../guide/Character";
import { Input } from "../ui/input";
import { picture, prefix } from "../../lib/guide/picture";
import { useVoice } from "../../lib/guide/voice";
import { Button, Field, useFlow } from "./ui";

type Answer = { sees: string; step: string | null; finished: boolean };
type Session = {
  controller: AbortController;
  checking?: boolean;
  last?: string;
  stream?: MediaStream;
  video?: HTMLVideoElement;
};
const failed = "I couldn’t read that. Try another picture.";

async function request(body: object, signal: AbortSignal) {
  const result = await fetch("/api/flow/guide", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  if (result.status === 429) throw Error("limit");
  if (!result.ok) throw Error();
  return result.json();
}

export function Guide() {
  const { uid } = useFlow();
  return <SessionGuide key={uid} />;
}

function SessionGuide() {
  const [available, setAvailable] = useState<boolean>();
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
    setGoal(text);
    setAnswer(undefined);
    setMessage("");
  };
  const voice = useVoice(changeGoal);
  const stopVoice = voice.stop;

  const stop = useCallback(() => {
    const active = session.current;
    session.current = null;
    if (active) done.current = [];
    active?.controller.abort();
    for (const track of active?.stream?.getTracks() ?? []) track.stop();
    if (active?.video) active.video.srcObject = null;
    stopVoice();
    setSharing(false);
    setBusy(false);
    setAnswer(undefined);
    setMessage("");
  }, [stopVoice]);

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
        if (!signal.aborted) setAvailable(result.available === true);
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
    stop();
    const active: Session = { controller: new AbortController() };
    session.current = active;
    setBusy(true);
    return active;
  }

  function refuse(active: Session, error: unknown) {
    if (active !== session.current) return;
    stop();
    setMessage(
      error instanceof Error && error.message === "limit"
        ? "Today’s limit is reached. Try again tomorrow."
        : failed
    );
  }

  async function look(active: Session, data: string) {
    if (active !== session.current) return;
    stopVoice();
    setAnswer(undefined);
    setBusy(true);
    try {
      const reply: Answer = await request(
        {
          op: "step",
          ask: goal,
          done: done.current,
          picture: { type: "image/png", data: data.slice(prefix.length) },
        },
        active.controller.signal
      );
      if (active !== session.current) return;
      if (reply.step && done.current.at(-1) !== reply.step)
        done.current = [...done.current, reply.step].slice(-20);
      setAnswer(reply);
      setBusy(false);
      if (!active.stream) session.current = null;
    } catch (error) {
      refuse(active, error);
    }
  }

  // Keep only a digest between looks. No picture in React state, the DOM, a URL or browser storage.
  async function frame(active: Session, force: boolean) {
    if (active !== session.current || !active.video || active.checking) return;
    active.checking = true;
    try {
      const data = picture(active.video);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
      if (active !== session.current) return;
      const key = new Uint8Array(digest).join("-");
      if (force || key !== active.last) {
        active.last = key;
        await look(active, data);
      }
    } catch (error) {
      refuse(active, error);
    } finally {
      if (active === session.current) active.checking = false;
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
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (active !== session.current) return;
      await frame(active, true);
      if (active !== session.current) return;
      const id = window.setInterval(() => void frame(active, false), 1500);
      signal.addEventListener("abort", () => window.clearInterval(id), { once: true });
    } catch {
      if (active !== session.current) return;
      stop();
      setMessage("Sharing stopped. You can send a picture instead.");
    }
  }

  async function send(image?: File) {
    if (!image || !goal.trim() || session.current) return;
    const active = start();
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(image.type) ||
        image.size > 20 * 1024 * 1024
      )
        throw Error();
      const bitmap = await createImageBitmap(image);
      try {
        if (session.current === active) void look(active, picture(bitmap));
      } finally {
        bitmap.close();
      }
    } catch (error) {
      refuse(active, error);
    }
  }

  const say = voice.say;
  useEffect(() => {
    if (answer) say(answer.step ? `${answer.sees}. ${answer.step}` : answer.sees);
  }, [answer, say]);
  const locked = sharing || busy;
  const disabled = !goal.trim() || voice.listening || locked;
  const pose = voice.listening
    ? "Listening"
    : busy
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
              <Button onClick={stop}>Stop sharing</Button>
            </div>
          )}
          <div className="guide-scene" aria-live="polite">
            <Character pose={pose} />
            <div>
              {answer ? (
                <>
                  <p dir="auto">{answer.sees}</p>
                  {answer.step && <h2 dir="auto">{answer.step}</h2>}
                </>
              ) : (
                <h2>{busy ? "Looking now…" : "One step at a time"}</h2>
              )}
              {message && <p>{message}</p>}
            </div>
          </div>
          <Field
            label="What do you want to do?"
            value={goal}
            maxLength={2000}
            autoComplete="off"
            disabled={locked || voice.listening}
            onChange={(event) => {
              voice.stop();
              changeGoal(event.target.value);
            }}
          />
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
              ? "I look when you share a window, when it changes and when you press Done, next."
              : "Window sharing isn’t available here. Send a picture from your camera or files."}
          </p>
          <p>I look once per picture you send. I can’t control your device or save pictures.</p>
          <div className="guide-row">
            {sharing ? (
              <Button
                className="primary"
                disabled={busy}
                onClick={() => {
                  if (session.current) void frame(session.current, true);
                }}
              >
                Done, next
              </Button>
            ) : busy ? (
              <Button onClick={stop}>Stop</Button>
            ) : (
              <>
                {desktop && (
                  <Button className="primary" disabled={disabled} onClick={share}>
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
                      void send(image);
                    }}
                  />
                ))}
              </>
            )}
          </div>
          <small>Test guide · I can only read the sample registration form.</small>
        </>
      )}
    </div>
  );
}
