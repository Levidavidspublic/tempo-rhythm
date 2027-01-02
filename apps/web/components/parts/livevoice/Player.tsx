"use client";

import { Volume2 } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Quiet } from "@/components/look";
import { useNewLook } from "@/components/look/mark";
import { back, cancelDownload, initial, ordinary, pause, removeVoice, snapshot, speed, start, subscribe, unlock } from "@/lib/parts/livevoice";
import pack from "@/lib/parts/livevoice/pack.json";

type Props = {
  id?: string;
  playing?: boolean;
  onRead?: () => void;
  onDevice?: () => void;
  deviceButton?: ReactNode;
  onStop?: () => void;
  recording?: HTMLAudioElement;
  text?: string;
  hebrew?: boolean;
};

const messages = {
  absent: "Download the English voice to hear answers on this device.",
  loading: "Preparing the voice. You can keep reading.",
  ready: "The English voice is ready on this device.",
  slow: "This device needs more time to speak than to play the sound. You can keep reading.",
  memory: "There isn’t enough memory for this voice. You can keep reading.",
  unavailable: "The English voice isn’t available to download right now. You can keep reading.",
  failed: "The English voice couldn’t start. You can keep reading.",
};

export default function Player({ id, playing, onRead, onDevice, deviceButton, onStop, recording, text, hebrew }: Props) {
  const voice = useSyncExternalStore(subscribe, snapshot, () => initial);
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState(1);
  const fresh = useNewLook();
  const [open, show] = useState(false);
  const allowed = useMemo(() => !text || ordinary(text), [text]);
  const deviceOnly = hebrew || !!text?.match(/[א-ת]/u);
  useEffect(() => { if (allowed && !recording && !deviceOnly) void start(); }, [recording, deviceOnly, allowed]);
  if (!allowed) return null;
  const active = recording || (id && voice.id === id);
  const settings = !id;
  const waiting = voice.status === "loading";
  const ready = voice.status === "ready";
  const button = "tp-btn tp-btn--ghost tp-btn--sm";
  // In the new look an answer has one small speaker. What can be downloaded or used instead is said after the press.
  const speaker = fresh && !settings && !active && !playing;
  return (
    <span className="line" data-component="VoicePlayer" style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "var(--tp-space-2)" }}>
      {active ? <>
        {!recording && <mark dir="auto">{voice.line}</mark>}
        <button className={button} type="button" onClick={() => {
          if (!recording) return pause();
          if (recording.paused) void recording.play().then(() => setPaused(false), onStop);
          else { recording.pause(); setPaused(true); }
        }}>{(recording ? paused : voice.paused) ? "Resume" : "Pause"}</button>
        <button className={button} type="button" onClick={() => {
          if (recording) recording.currentTime = 0;
          else back();
        }}>Back one line</button>
        <button className={button} type="button" onClick={() => {
          if (!recording) return speed();
          recording.playbackRate = rate === 1 ? 1.2 : rate === 1.2 ? 0.85 : 1;
          setRate(recording.playbackRate);
        }}>Speed {recording ? rate : voice.speed}×</button>
      </> : !playing && <>
        {speaker && <Quiet aria-label="Read aloud" aria-expanded={ready && !deviceOnly ? undefined : open} onClick={() => {
          if (deviceOnly || !ready) return show(!open);
          unlock();
          onRead?.();
        }}><Volume2 aria-hidden="true" size={19} /></Quiet>}
        {(!speaker || open) && <>
        {!deviceOnly && (settings || !ready) && <output>{waiting && voice.progress !== undefined
          ? `Downloading the English voice · ${voice.progress}%` : messages[voice.status]}</output>}
        {!deviceOnly && waiting && !voice.saved &&
          <button type="button" className={button} onClick={cancelDownload}>Cancel download</button>}
        {!deviceOnly && !ready && !waiting && voice.status !== "memory" &&
          <button type="button" className={button} onClick={() => void start(true)}>
            {voice.saved ? "Try the voice again" : `Download voice · ${pack.mb} MB`}
          </button>}
        {settings && voice.saved && <button className={button} type="button" onClick={() => void removeVoice()}>
          {waiting ? "Cancel and remove voice" : "Delete downloaded voice"}
        </button>}
        {!settings && !deviceOnly && ready && !speaker && <button type="button" className={button} onClick={() => { unlock(); onRead?.(); }}>Read aloud</button>}
        {(deviceButton || onDevice) && (deviceOnly || !ready) && <>
          <output>{hebrew ? "הלחיצה תשמיע את הקול הרגיל של המכשיר." : "This button uses your device’s plain voice."}</output>
          {deviceButton ?? <button type="button" className={button} onClick={onDevice}>{hebrew ? "להשמיע בקול של המכשיר" : "Use this device’s voice"}</button>}
        </>}
        </>}
      </>}
      {(active || playing) && <button className={button} type="button" onClick={onStop}>Stop reading</button>}
    </span>
  );
}
