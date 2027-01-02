import { needsDeviceVoice } from "../../ai/crisis";
import { saysMedicine } from "../../ai/dose";
import { findDanger } from "../../ai/help-scan";
import { devicePlan } from "../../voice-device";
import { helpOnPage } from "../guide/help";
import { registerSound } from "./output";
import pack from "./pack.json";

const enabled = process.env.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE === "1";
const cacheName = "tempo-english-voice";
const address = `/_next/static/livevoice/${pack.sha256}.js`;
export { helpOnPage as helpVisible };

// Screen the whole reply before splitting it. Later words can change the decision.
export function ordinary(text: string) {
  return !!text.trim() && !/\b(?:101|1201)\b/u.test(text) &&
    !needsDeviceVoice(text) && !findDanger(text) && !saysMedicine(text);
}
export function canRead(text: string) {
  return ordinary(text) && !/[א-ת]/u.test(text);
}

export function linesOf(text: string) {
  const lines: string[] = [];
  for (let line of text.trim().split(/(?<=[.!?])\s+|[\r\n]+/)) {
    while (line.length > 180) {
      const cut = line.lastIndexOf(" ", 180);
      const end = cut > 0 ? cut : 180;
      lines.push(line.slice(0, end));
      line = line.slice(end).trimStart();
    }
    if (line.trim()) lines.push(line.trim());
  }
  return lines;
}

export function fastEnough(duration: number, elapsed: number, first: number) {
  return first > 0 && first < 900 && elapsed > 0 && duration >= 1.3 * elapsed;
}

export async function verified(blob: Blob, hash: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") === hash;
}

type State = {
  status: "absent" | "loading" | "ready" | "slow" | "memory" | "unavailable" | "failed";
  saved: boolean;
  progress?: number;
  id?: string;
  line?: string;
  paused: boolean;
  speed: number;
};
export const initial: State = { status: "absent", saved: false, paused: false, speed: 1 };
let state = initial;
const listeners = new Set<() => void>();
export const snapshot = () => state;
export function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}
function update(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const notify of listeners) notify();
}

let worker: Worker | undefined;
type Attempt = { controller: AbortController; download: boolean; done: Promise<void> };
let loading: Attempt | undefined;
function probe(blob: Blob, gpu: boolean, signal: AbortSignal) {
  return new Promise<Worker>((resolve, reject) => {
    const url = URL.createObjectURL(blob.slice(0, blob.size, "text/javascript"));
    let candidate: Worker;
    try { candidate = new Worker(url); }
    catch (error) {
      URL.revokeObjectURL(url);
      return reject(error);
    }
    const clear = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      signal.removeEventListener("abort", cancel);
    };
    const fail = (slow = false) => {
      clear();
      candidate.terminate();
      reject(Error(slow ? "slow" : "failed"));
    };
    const cancel = () => fail();
    const timer = setTimeout(() => fail(true), gpu ? 8000 : 12000);
    signal.addEventListener("abort", cancel);
    candidate.onerror = cancel;
    candidate.onmessage = ({ data }) => {
      if (data.error) return fail();
      if (!fastEnough(data.duration, data.elapsed, data.first)) return fail(true);
      clear();
      resolve(candidate);
    };
    candidate.postMessage({ start: true, gpu });
  });
}

async function prepare(attempt: Attempt) {
  const { signal } = attempt.controller;
  const cache = await caches.open(cacheName);
  let response = await cache.match(address);
  signal.throwIfAborted();
  if (!response && !attempt.download) return;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (memory && memory < 2) {
    update({ status: "memory", saved: !!response });
    return;
  }
  update({ status: "loading", saved: !!response, progress: response ? undefined : 0 });
  const saved = !!response;
  response ??= await fetch(address, { cache: "no-store", mode: "same-origin", redirect: "error", signal });
  if (!response.ok) {
    if (!signal.aborted) update({ status: "unavailable", progress: undefined });
    return;
  }
  let received = 0;
  const body = !saved && response.body ? new Response(response.body.pipeThrough(new TransformStream({
    transform(chunk: Uint8Array, stream) {
      received += chunk.length;
      const progress = Math.min(100, Math.floor(100 * received / pack.bytes));
      if (!signal.aborted && progress !== state.progress) update({ progress });
      stream.enqueue(chunk);
    },
  }), { signal })) : response;
  const blob = await body.blob();
  signal.throwIfAborted();
  if (!await verified(blob, pack.sha256)) {
    await cache.delete(address);
    if (!signal.aborted) update({ saved: false });
    throw Error();
  }
  signal.throwIfAborted();
  if (!saved) await cache.put(address, new Response(blob));
  signal.throwIfAborted();
  update({ saved: true, progress: undefined });
  const gpu = (await devicePlan()).speak === "webgpu";
  signal.throwIfAborted();
  const candidate = gpu ? await probe(blob, true, signal).catch(() => undefined) : undefined;
  signal.throwIfAborted();
  const ready = candidate ?? await probe(blob, false, signal);
  if (signal.aborted) return ready.terminate();
  try {
    await prepareOutput(signal);
    signal.throwIfAborted();
  } catch (error) {
    ready.terminate();
    throw error;
  }
  worker = ready;
  worker.onerror = failed;
  worker.onmessage = soundOut;
  update({ status: "ready" });
}

// Only the download button supplies true. A cache miss after eviction never starts a fetch.
export function start(download = false) {
  if (!enabled || worker) return Promise.resolve();
  if (loading) {
    loading.download ||= download;
    return loading.done;
  }
  if (!download && state.status !== "absent") return Promise.resolve();
  const controller = new AbortController();
  const attempt = { controller, download, done: Promise.resolve() };
  loading = attempt;
  const cancelled = new Promise<void>(resolve => {
    controller.signal.addEventListener("abort", () => resolve(), { once: true });
  });
  const timer = setTimeout(() => {
    if (loading !== attempt) return;
    controller.abort();
    update({ status: "failed" });
  }, 90000);
  attempt.done = Promise.race([prepare(attempt), cancelled]).catch(error => {
    if (!controller.signal.aborted) update({ status: error?.message === "slow" ? "slow" : "failed" });
  }).finally(() => {
    clearTimeout(timer);
    if (loading === attempt) loading = undefined;
  });
  return attempt.done;
}

export function cancelDownload() {
  if (!loading || state.saved) return;
  loading.controller.abort();
  loading = undefined;
  update({ status: "absent", progress: undefined });
}

export async function removeVoice() {
  loading?.controller.abort();
  loading = undefined;
  finish();
  closeOutput();
  worker?.terminate();
  worker = undefined;
  try {
    await caches.delete(cacheName);
    state = initial;
    update({});
  } catch { update({ status: "failed" }); }
}

let context: AudioContext | undefined;
let output: AudioContext | undefined;
let idleTimer: ReturnType<typeof setTimeout>;
const queued = new Set<AudioBufferSourceNode>();

function closeOutput() {
  clearTimeout(idleTimer);
  void output?.close().catch(() => {});
  output = undefined;
}

function idle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!context) void output?.suspend().catch(() => {});
  }, 8000);
}

// Opening the audio device itself can take seconds. Render silence during setup,
// then reuse this clock. A browser that needs a gesture waits for the Read tap.
async function prepareOutput(signal: AbortSignal) {
  const audio = new AudioContext();
  output = audio;
  if (audio.state === "suspended" && !navigator.userActivation?.isActive) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const source = audio.createBufferSource();
      source.buffer = audio.createBuffer(1, 4096, audio.sampleRate);
      source.connect(audio.destination);
      const timeout = setTimeout(() => reject(Error("slow")), 4000);
      source.onended = () => { clearTimeout(timeout); resolve(); };
      source.start();
    });
    if (output === audio) idle();
  } catch (error) {
    if (output === audio) closeOutput();
    if (!signal.aborted) throw error;
  }
}

// Keep the tap's activation even when the account check finishes asynchronously.
export function unlock() {
  if (!context && output?.state === "suspended") {
    void output.resume().catch(() => {});
    idle();
  }
}
let key = 0, index = 0, next = 0;
let lines: string[] = [];
let timer: ReturnType<typeof setTimeout>;
let ended: ((completed: boolean) => void) | undefined;
let firstSound = 0;
let unwatch: (() => void) | undefined;
let resumeTimer: ReturnType<typeof setTimeout>;
let last: AudioBufferSourceNode | undefined;
let complete = false;
let meter: AnalyserNode | undefined;
const samples = new Float32Array(256);
export function volume() {
  if (!meter || state.paused) return 0;
  meter.getFloatTimeDomainData(samples);
  return Math.min(1, Math.max(...samples) * 7);
}

function clearLine() {
  key++;
  clearTimeout(timer);
  worker?.postMessage({ stop: true });
  meter?.disconnect();
  for (const node of queued) node.stop();
  queued.clear();
  meter = undefined;
  last = undefined;
  complete = false;
}

export function stop() {
  finish(false);
}

function finish(completed = false) {
  const notify = ended;
  ended = undefined;
  clearLine();
  cancelAnimationFrame(firstSound);
  clearTimeout(resumeTimer);
  unwatch?.();
  unwatch = undefined;
  if (context) idle();
  context = undefined;
  lines = [];
  update({ id: undefined, line: undefined, paused: false });
  notify?.(completed);
}
function failed() {
  finish();
  closeOutput();
  worker?.terminate();
  worker = undefined;
  update({ status: "failed" });
}

// Device speech uses the same interruption rules, even when the guide isn't mounted.
export function watchPage(end: () => void) {
  const path = location.pathname;
  function checkPage() {
    if (document.hidden || location.pathname !== path || helpOnPage()) end();
  }
  function checkInput(event: Event) {
    const target = event.target;
    if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === "text")) {
      if (target.value && (target.value.length > 4000 || !ordinary(target.value))) end();
    }
  }
  const watching = new MutationObserver(checkPage);
  watching.observe(document.body, { childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ["hidden", "class", "style"] });
  window.addEventListener("pagehide", end);
  window.addEventListener("popstate", checkPage);
  document.addEventListener("visibilitychange", checkPage);
  document.addEventListener("input", checkInput, true);
  return () => {
    watching.disconnect();
    window.removeEventListener("pagehide", end);
    window.removeEventListener("popstate", checkPage);
    document.removeEventListener("visibilitychange", checkPage);
    document.removeEventListener("input", checkInput, true);
  };
}

function speakLine() {
  clearLine();
  if (!context || !worker || helpOnPage()) return stop();
  if (!lines[index]) return finish(true);
  next = 0;
  meter = context.createAnalyser();
  meter.fftSize = samples.length;
  meter.connect(context.destination);
  update({ line: lines[index] });
  timer = setTimeout(failed, 4000);
  worker.postMessage({ text: lines[index], key });
}

function advance() {
  if (complete && !last) {
    index++;
    speakLine();
  }
}

function soundOut({ data }: MessageEvent) {
  if (!context || !meter || data.key !== key) return;
  clearTimeout(timer);
  if (data.error) return failed();
  if (data.done) {
    complete = true;
    return advance();
  }
  const pcm: Float32Array = data.pcm;
  const buffer = context.createBuffer(1, pcm.length, 24000);
  buffer.getChannelData(0).set(pcm);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.connect(meter);
  node.playbackRate.value = state.speed;
  next = Math.max(next, context.currentTime);
  node.start(next);
  queued.add(node);
  next += buffer.duration / state.speed;
  last = node;
  node.onended = () => {
    queued.delete(node);
    if (last !== node) return;
    last = undefined;
    advance();
  };
  timer = setTimeout(failed, 4000);
}

/** Call start first. Stop interrupts the current line and reports an incomplete turn. */
export function say(id: string, text: string, done: (completed: boolean) => void, started?: () => void) {
  if (!enabled || !worker || !canRead(text) || document.hidden || helpOnPage()) return false;
  registerSound(stop);
  if (!output) return false;
  clearTimeout(idleTimer);
  context = output;
  const current = context;
  resumeTimer = setTimeout(() => {
    if (context === current && current.state !== "running" && !state.paused) finish();
  }, 1500);
  void current.resume().catch(() => { if (context === current) finish(); });
  unwatch = watchPage(stop);
  ended = done;
  lines = linesOf(text);
  index = 0;
  update({ id });
  speakLine();
  if (started) {
    // Measure rendered sound, never the arrival of the first frame from the worker.
    const listen = () => {
      if (context !== current) return;
      if (volume() > 0.007) started();
      else firstSound = requestAnimationFrame(listen);
    };
    firstSound = requestAnimationFrame(listen);
  }
  return true;
}

export function pause() {
  if (!context) return;
  void (state.paused ? context.resume() : context.suspend()).catch(failed);
  update({ paused: !state.paused });
}
export function back() {
  index = Math.max(0, index - 1);
  speakLine();
}
export function speed() {
  update({ speed: state.speed === 1 ? 1.2 : state.speed === 1.2 ? 0.85 : 1 });
  speakLine();
}
