// One playback slot for recordings, local speech and streamed sound.
let current: (() => void) | undefined;

export function releaseSound() {
  const stop = current;
  current = undefined;
  stop?.();
}

let channel: BroadcastChannel | undefined;

// Nobody is heard and read to at the same time. The microphone says so before it opens, and every voice says so here
// before its first sound.
let heeding = false;

export function registerSound(stop: () => void) {
  releaseSound();
  if (typeof document !== "undefined") {
    if (!heeding) document.addEventListener("tempo:listening", releaseSound);
    heeding = true;
    document.dispatchEvent(new Event("tempo:reading"));
  }
  current = stop;
  if (process.env.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE !== "1" || typeof BroadcastChannel === "undefined") return;
  try {
    channel ??= new BroadcastChannel("tempo-voice");
    channel.onmessage = releaseSound;
    channel.postMessage("stop");
  } catch {
    // Browsers that block cross-window messages still share one slot on this page.
  }
}
