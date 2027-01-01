// The one ear: start, words so far, final words, stop. One at a time on this device. The sound goes from the
// microphone into a worker of this page and is gone. It is never sent, written down or kept.
import { type EarLang, readPack } from "./packs";

export type EarEnd = "done" | "refused" | "missing" | "busy" | "broken" | "left";
export type Hearing = {
  lang: EarLang;
  /** Names to spell right. They go to the worker of this page and nowhere else. */
  names?: readonly string[];
  /** Everything heard since the start, and whether the last words can still change. */
  words: (text: string, final: boolean) => void;
  listening: () => void;
  /** 0 to 1, about twenty times a second. */
  level?: (loud: number) => void;
  end: (why: EarEnd) => void;
};
export type Ear = {
  /** No more sound. The last words still come, then `end("done")`. */
  finish: () => void;
  /** Stops now. Words that are still on their way are dropped. */
  drop: () => void;
};

let active: Ear | undefined;
let engine: { lang: EarLang; worker: Worker; ready: Promise<void> } | undefined;
let rest: ReturnType<typeof setTimeout> | undefined;
function closeEngine() {
  clearTimeout(rest);
  engine?.worker.terminate();
  engine = undefined;
}
function openEngine(lang: EarLang) {
  clearTimeout(rest);
  if (engine?.lang === lang) return engine;
  closeEngine();
  const worker = new Worker("/ear/worker.js");
  const ready = readPack(lang).then(({ pack, voice }) => new Promise<void>((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.type === "ready" ? resolve() : reject(Error("broken")));
    worker.onerror = () => reject(Error("broken"));
    worker.postMessage({ type: "load", pack, voice }, [pack, voice]);
  }));
  engine = { lang, worker, ready };
  return engine;
}

const channel = () => (typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("tempo-ear"));
/** Ends listening anywhere in this page. Read aloud calls it before the first sound. */
export function stopListening() {
  active?.finish();
}
export const isListening = () => !!active;

function reason(error: unknown): EarEnd {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "refused";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "broken";
}

export function listen({ lang, names = [], words, listening, level, end }: Hearing): Ear {
  active?.drop();
  // Every voice stops before the microphone opens. A player that starts later ends the listening in the same way.
  document.dispatchEvent(new Event("tempo:listening"));
  let sound: MediaStream | undefined;
  let context: AudioContext | undefined;
  let over = false;
  let finishing = false;
  let final = "";
  let opened: typeof engine;
  const tabs = channel();
  const me = crypto.randomUUID();
  function quiet() {
    for (const track of sound?.getTracks() ?? []) track.stop();
    sound = undefined;
    void context?.close().catch(() => {});
    context = undefined;
    level?.(0);
  }
  function close(why: EarEnd) {
    if (over) return;
    over = true;
    quiet();
    clearTimeout(limit);
    clearInterval(voices);
    document.removeEventListener("tempo:reading", finish);
    tabs?.close();
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", drop);
    document.removeEventListener("tempo:person-changed", drop);
    if (active === ear) active = undefined;
    // Words still being worked on belong to nobody now, so the worker goes. After a good end it waits a minute.
    if (why !== "done") closeEngine();
    else {
      clearTimeout(rest);
      rest = setTimeout(closeEngine, 60_000);
    }
    end(why);
  }
  let limit: ReturnType<typeof setTimeout> | undefined;
  function finish() {
    if (over || finishing) return;
    // Stopped before the microphone was open.
    if (!sound) return close("left");
    finishing = true;
    quiet();
    opened?.worker.postMessage({ type: "finish" });
    // A slow device gets time for its last words. What already stands in the field stays in any case.
    limit = setTimeout(() => close("broken"), 15_000);
  }
  document.addEventListener("tempo:reading", finish);
  // Some screens read with the voice of the browser and say nothing about it.
  const voices = setInterval(() => { if (window.speechSynthesis?.speaking) finish(); }, 250);
  const drop = () => close("left");
  const hidden = () => { if (document.hidden) finish(); };
  const ear: Ear = { finish, drop };
  active = ear;
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", drop);
  document.addEventListener("tempo:person-changed", drop);
  if (tabs) {
    tabs.onmessage = ({ data }) => { if (data !== me) finish(); };
    tabs.postMessage(me);
  }

  void (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return close("missing");
      // Ask for the microphone at once: a browser only asks right after a tap.
      const asked = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      // If the pack fails first, the microphone must still be closed when the answer comes.
      asked.then((stream) => { if (over) for (const track of stream.getTracks()) track.stop(); }, () => {});
      const engineReady = openEngine(lang);
      engineReady.ready.catch(() => {});
      // Made beside the question, so that no word is lost between the yes and the first piece of sound.
      const room = new AudioContext();
      context = room;
      const opening = room.audioWorklet.addModule("/ear/microphone.js");
      opening.catch(() => {});
      const stream = await asked;
      if (over) return;
      sound = stream;
      // Somebody starts to speak at once. What comes before the pack is open waits here, in this page, and is not lost.
      const waiting: Float32Array<ArrayBuffer>[] = [];
      let hear = (piece: Float32Array<ArrayBuffer>) => { waiting.push(piece); };
      await opening;
      if (over || finishing) return close("left");
      const node = new AudioWorkletNode(room, "microphone");
      node.port.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>>) => {
        if (over || finishing) return;
        level?.(Math.min(1, Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length) * 6));
        hear(data);
      };
      room.createMediaStreamSource(stream).connect(node);
      if (room.state === "suspended") await room.resume();
      // Somebody pulled out the microphone.
      for (const track of stream.getTracks()) track.addEventListener("ended", finish);
      if (over) return;
      if (!finishing) listening();
      await engineReady.ready;
      if (over) return;
      const { worker } = engineReady;
      worker.onerror = () => close("broken");
      worker.onmessage = ({ data }) => {
        if (over) return;
        if (data.type === "broken") return close("broken");
        if (data.type === "done") return close("done");
        if (data.type === "final") final += data.words;
        words((final + (data.type === "soFar" ? data.words : "")).trim(), data.type === "final");
      };
      worker.postMessage({ type: "start", lang, names: names.join(", "), strength: lang === "en" ? 3 : 2,
        saving: (navigator.hardwareConcurrency ?? 8) <= 4 });
      hear = (piece) => worker.postMessage({ type: "sound", sound: piece }, [piece.buffer]);
      for (const piece of waiting) hear(piece);
      opened = engineReady;
      if (finishing) worker.postMessage({ type: "finish" });
    } catch (error) {
      close(reason(error));
    }
  })();
  return ear;
}
