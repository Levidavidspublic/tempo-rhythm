import { type Noise, noise } from "./noise";

function ramp(node: GainNode, target: number, duration: number) {
  const now = node.context.currentTime;
  const gain = node.gain;
  const current = gain.value;
  if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
  else gain.cancelScheduledValues(now);
  // A ramp without a start event can interpolate from the preceding event,
  // even when that event was many seconds ago.
  gain.setValueAtTime(current, now);
  gain.linearRampToValueAtTime(target, now + duration);
}

function playback(ctx: AudioContext | OfflineAudioContext, muted: boolean, expire: () => void) {
  const volume = ctx.createGain();
  const speech = ctx.createGain();
  const timer = ctx.createGain();
  volume.connect(speech).connect(timer).connect(ctx.destination);
  volume.gain.value = 0;
  speech.gain.value = muted ? 0 : 1;
  const sources = new Map<AudioBufferSourceNode, GainNode>();
  let alarm: ReturnType<typeof setTimeout> | undefined;
  let deadline = Infinity;
  let wallEnd = Infinity;
  let poll: ReturnType<typeof setTimeout> | undefined;
  let release: (() => void) | undefined;

  function silence() {
    clearTimeout(poll);
    release?.();
    release = undefined;
  }

  return {
    expired: () => ctx.currentTime >= deadline || Date.now() >= wallEnd,
    choose(kind: Noise) {
      const buffer = noise(ctx, kind);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const mix = ctx.createGain();
      mix.gain.value = 0;
      source.connect(mix).connect(volume);
      for (const [old, gain] of sources) {
        ramp(gain, 0, 0.06);
        old.stop(ctx.currentTime + 0.07);
      }
      sources.set(source, mix);
      source.onended = () => {
        source.disconnect();
        mix.disconnect();
        sources.delete(source);
      };
      source.start();
      ramp(mix, 1, 0.06);
    },
    level(percent: number) {
      ramp(volume, percent / 100, 0.06);
    },
    endAfter(minutes: number) {
      clearTimeout(alarm);
      const seconds = minutes * 60;
      const now = ctx.currentTime;
      deadline = seconds ? now + seconds : Infinity;
      wallEnd = seconds ? Date.now() + seconds * 1000 : Infinity;
      ramp(timer, 1, 0.08);
      if (seconds) {
        timer.gain.setValueAtTime(1, deadline - 2);
        timer.gain.linearRampToValueAtTime(0, deadline);
        alarm = setTimeout(expire, seconds * 1000);
      }
    },
    quiet() {
      ramp(speech, 0, 0.08);
      const latency = "baseLatency" in ctx ? ctx.baseLatency : 0;
      const output = "outputLatency" in ctx ? ctx.outputLatency : 0;
      const delay = Number.isFinite(latency + output) ? Math.max(0, latency + output) : 0;
      const until = ctx.currentTime + 0.08 + delay;
      // Allow for buffered output without trusting an unbounded device estimate.
      const limit = performance.now() + Math.min(1000, 350 + delay * 1000);
      return new Promise<void>((resolve) => {
        release = resolve;
        function check() {
          if (ctx.currentTime >= until) return silence();
          if (ctx.state === "closed") return expire();
          // Offline rendering pauses deliberately to schedule events. Live clocks
          // can stop even while reporting running. Latch silence before release
          // so a returning device cannot play the unfinished fade over speech.
          if (("close" in ctx && ctx.state !== "running") || performance.now() >= limit) {
            speech.gain.cancelScheduledValues(0);
            speech.gain.setValueAtTime(0, ctx.currentTime);
            return silence();
          }
          poll = setTimeout(check, 10);
        }
        check();
      });
    },
    restore() {
      silence();
      ramp(speech, 1, 0.18);
    },
    close() {
      clearTimeout(alarm);
      silence();
      for (const [source, mix] of sources) {
        source.onended = null;
        source.stop();
        source.disconnect();
        mix.disconnect();
      }
      sources.clear();
      volume.disconnect();
      speech.disconnect();
      timer.disconnect();
    },
  };
}

const initial = {
  kind: "brown" as Noise,
  volume: 25,
  minutes: 25,
  playing: false,
  unavailable: false,
};

export function createCalmSound(
  open: () => AudioContext | OfflineAudioContext = () => new AudioContext()
) {
  let state = initial;
  let context: AudioContext | OfflineAudioContext | undefined;
  let audio: ReturnType<typeof playback> | undefined;
  let disposed = false;
  const listeners = new Set<() => void>();
  const holds = new Set<symbol>();
  let ready = Promise.resolve();

  function update(change: Partial<typeof state>) {
    state = { ...state, ...change };
    for (const notify of listeners) notify();
  }
  function stop() {
    audio?.close();
    audio = undefined;
    if (context && "close" in context) void context.close().catch(() => {});
    context = undefined;
    update(initial);
  }
  function play() {
    if (disposed || audio) return;
    function failed() {
      stop();
      update({ unavailable: true });
    }
    try {
      const ctx = open();
      context = ctx;
      if ("close" in ctx) {
        void ctx.resume().catch(() => {
          if (context === ctx) failed();
        });
      }
      audio = playback(ctx, holds.size > 0, stop);
      audio.choose(state.kind);
      audio.level(state.volume);
      audio.endAfter(state.minutes);
      update({ playing: true, unavailable: false });
    } catch {
      failed();
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(notify: () => void) {
      if (!disposed) listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    play,
    stop,
    choose(kind: Noise) {
      if (disposed || kind === state.kind) return;
      audio?.choose(kind);
      update({ kind });
    },
    setVolume(volume: number) {
      if (disposed || !Number.isFinite(volume)) return;
      volume = Math.min(100, Math.max(0, volume));
      audio?.level(volume);
      update({ volume });
    },
    setMinutes(minutes: number) {
      if (disposed || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440) return;
      audio?.endAfter(minutes);
      update({ minutes });
    },
    beforeSpeech() {
      const key = Symbol();
      if (!disposed) {
        holds.add(key);
        if (holds.size === 1) ready = audio?.quiet() ?? Promise.resolve();
      }
      let producing = true;
      let playing = false;
      function finish() {
        if (!holds.delete(key) || holds.size) return;
        if (audio?.expired()) stop();
        else audio?.restore();
      }
      return {
        ready,
        finish,
        // A queue can empty while the next checked sentence is still arriving.
        complete() {
          producing = false;
          if (!playing) finish();
        },
        state(event: "playing" | "idle" | "unavailable") {
          playing = event === "playing";
          if (event === "unavailable" || (!playing && !producing)) finish();
        },
      };
    },
    dispose() {
      disposed = true;
      holds.clear();
      stop();
      listeners.clear();
    },
  };
}
