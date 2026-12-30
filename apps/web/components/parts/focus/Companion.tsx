import { useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { Mascot } from "../../flow/Zen";
import { Button } from "../../flow/ui";

export type Face = ComponentType<{ looking: boolean; still: boolean }>;
export const Metronome: Face = ({ looking, still }) => (
  <span className="beside-face" data-working={!still && !looking}>
    <Mascot pose={still ? "resting" : looking ? "steady" : "leaning"} />
  </span>
);

export interface CalmSound {
  start(): () => void;
}

// Local example until Calm is assembled. One user gesture, no stream or file.
export const softAir: CalmSound = {
  start() {
    const audio = new AudioContext();
    const source = audio.createBufferSource();
    const buffer = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < samples.length; i++) {
      last = last * 0.98 + (Math.random() - 0.5) * 0.009;
      samples[i] = last;
    }
    source.buffer = buffer;
    source.loop = true;
    source.connect(audio.destination);
    source.start();
    return () => { source.stop(); void audio.close(); };
  },
};

export function Sound({ sound }: { sound: CalmSound }) {
  const [playing, play] = useState(false);
  const [failed, fail] = useState(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  return failed ? <output>Sound is unavailable.</output> :
    <Button aria-pressed={playing} onClick={() => {
      try {
        if (playing) { stop.current?.(); stop.current = undefined; }
        else stop.current = sound.start();
        play(!playing);
      } catch { fail(true); }
    }}>{playing ? "Turn sound off" : "Soft air"}</Button>;
}

type PiP = { requestWindow(options: { width: number; height: number }): Promise<Window> };
export function SmallWindow({ time, message, Face, still, looking }: {
  time: string; message: string; Face: Face; still: boolean; looking: boolean;
}) {
  const api = (window as Window & { documentPictureInPicture?: PiP }).documentPictureInPicture;
  const [pip, show] = useState<Window>();
  const [failed, fail] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => () => pip?.close(), [pip]);
  if (!api) return null;
  if (failed) return <output>Small window is unavailable.</output>;
  async function open() {
    try {
      const small = await api!.requestWindow({ width: 350, height: 245 });
      if (!alive.current) return small.close();
      small.addEventListener("pagehide", () => show(undefined), { once: true });
      const doc = small.document;
      doc.title = "Work beside me";
      doc.documentElement.dir = document.querySelector(".tf")?.getAttribute("dir") || "ltr";
      for (const style of document.querySelectorAll('style, link[rel="stylesheet"]')) {
        doc.head.append(style.cloneNode(true));
      }
      show(small);
    } catch { fail(true); }
  }
  return pip ? <>
    <Button onClick={() => pip.close()}>Close small window</Button>
    {createPortal(<div className="tf" data-tempo-flow="">
      <div className="beside beside-mini">
        <Face looking={looking} still={still} />
        <strong dir="ltr">{time}</strong>
        <output dir="auto">{message}</output>
        <Button onClick={() => { window.focus(); pip.close(); }}>Back to Tempo</Button>
      </div>
    </div>, pip.document.body)}
  </> : <Button onClick={open}>Small window</Button>;
}
