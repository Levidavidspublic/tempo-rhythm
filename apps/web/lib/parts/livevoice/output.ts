// One playback slot for recordings, local speech and streamed sound.
let current: (() => void) | undefined;

export function releaseSound() {
  const stop = current;
  current = undefined;
  stop?.();
}

export function registerSound(stop: () => void) {
  releaseSound();
  current = stop;
}
