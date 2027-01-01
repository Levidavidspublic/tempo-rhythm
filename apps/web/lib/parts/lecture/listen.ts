import { recorderMime, type SpeechEvent } from "../../voice-runtime";

type Result = { isFinal: boolean; 0: { transcript: string } };
type LocalSpeech = {
  processLocally: boolean;
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (event: { resultIndex: number; results: ArrayLike<Result> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
};
type Options = { langs: string[]; processLocally: true };
type Engine = {
  new(): LocalSpeech;
  available?(options: Options): Promise<string>;
  install?(options: Options): Promise<boolean>;
};

function engine() {
  const host = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition;
}

const languages = [{ code: "en-US", name: "English" }, { code: "he-IL", name: "עברית" }];
const options = (code: string): Options => ({ langs: [code], processLocally: true });

export async function localLanguages() {
  const Speech = engine();
  if (!Speech?.available || !("processLocally" in new Speech())) return [];
  const checked = await Promise.all(languages.map(async language => {
    const status = await Speech.available!(options(language.code)).catch(() => "unavailable");
    return { ...language, status };
  }));
  return checked.filter(l => l.status === "available" ||
    (Speech.install && (l.status === "downloadable" || l.status === "downloading")));
}

export async function download(code: string) {
  if (!await engine()?.install?.(options(code))) throw Error("Download failed");
}

export interface Listener {
  done: Promise<void>;
}
export async function listen(lang: string, keep: boolean, hear: (event: SpeechEvent) => void,
  sound: (data: Blob) => Promise<unknown>, end: (reason: string) => void, signal: AbortSignal): Promise<Listener> {
  const Speech = engine();
  const speech = Speech && new Speech();
  if (!speech || !("processLocally" in speech)) throw Error("No local speech");
  speech.processLocally = true;
  if (!speech.processLocally) throw Error("No local speech");
  if (await Speech?.available?.(options(lang)) !== "available") throw Error("Language unavailable");
  speech.lang = lang;
  speech.interimResults = true;
  // Restart at utterance boundaries so the engine's results list cannot grow for hours.
  speech.continuous = false;
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let resolveEnd: () => void = () => {};
  const done = new Promise<void>(resolve => { resolveEnd = resolve; });
  let stopped = false;
  let soundFailed = false;
  let active = false;
  let timer = 0;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    if (active) {
      speech?.stop();
      window.setTimeout(resolveEnd, 3000);
    } else resolveEnd();
    if (recorder?.state === "recording") recorder.stop();
    for (const track of stream?.getTracks() ?? []) track.stop();
  }
  function finish(reason: string) {
    if (stopped) return;
    stop();
    end(reason);
  }
  speech.onresult = e => {
    // Interim fragments together form one revisable tail, including unchanged prefixes.
    const fragments: string[] = [];
    for (let i = 0; i < e.results.length; i++) {
      const row = e.results[i];
      const text = row[0].transcript.trim();
      if (!text) continue;
      if (!row.isFinal) fragments.push(text);
      else if (i >= e.resultIndex) hear({ kind: "final", text });
    }
    if (fragments.length) hear({ kind: "interim", text: fragments.join(" ") });
  };
  speech.onerror = e => {
    if (e.error !== "no-speech") finish("Listening stopped. Check microphone access and the speech language on this device.");
  };
  speech.onend = () => {
    active = false;
    if (stopped) resolveEnd();
    if (!stopped) timer = window.setTimeout(() => {
      try { hear({ kind: "speechStarted" }); speech.start(); active = true; }
      catch { finish("Listening stopped. You can start again."); }
    }, 100);
  };
  try {
    if (keep) {
      const mimeType = recorderMime(mime => MediaRecorder.isTypeSupported(mime));
      if (!mimeType) throw Error("No recorder");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
      recorder.ondataavailable = e => {
        if (e.data.size) void sound(e.data).catch(() => {
          // The final chunk can arrive after stop has already released the microphone.
          if (soundFailed) return;
          soundFailed = true;
          stop();
          end("Could not save sound. Check device space.");
        });
      };
      recorder.onerror = () => finish("Sound stopped. Check your microphone.");
      recorder.start(5000);
    }
    if (signal.aborted) throw Error("Cancelled");
    signal.addEventListener("abort", stop, { once: true });
    speech.start();
    active = true;
    return { done };
  } catch (error) {
    stop();
    throw error;
  }
}
