// Device-only hint for the optional Today link. Never includes task or stamp data.
export function hint(uid: string, on: boolean) {
  try {
    if (on) localStorage.setItem("tempo:play:" + uid, "1");
    else localStorage.removeItem("tempo:play:" + uid);
  } catch {
    /* The book still works with storage disabled. */
  }
}
export function todayHint(uid: string) {
  try {
    return localStorage.getItem("tempo:play:" + uid) === "1";
  } catch {
    return false;
  }
}
const deviceDay = () => new Date().toDateString();
let quiet = "";
export function hideToday() {
  quiet = deviceDay();
  try {
    localStorage.setItem("tempo:quiet-page", quiet);
  } catch {
    /* memory fallback */
  }
  window.dispatchEvent(new Event("tempo:quiet-page"));
}
export function hidden() {
  try {
    return quiet === deviceDay() || localStorage.getItem("tempo:quiet-page") === deviceDay();
  } catch {
    return quiet === deviceDay();
  }
}

// SOUND-ALL belongs to the device settings part. Missing consent means silence.
export interface AudioChoice {
  allowed: boolean;
}
export const silent: AudioChoice = { allowed: false };
export function chime(choice: AudioChoice) {
  if (!choice.allowed || !window.AudioContext) return;
  const audio = new AudioContext();
  const tone = audio.createOscillator(),
    gain = audio.createGain();
  gain.gain.value = 0.035;
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.35);
  tone.connect(gain).connect(audio.destination);
  tone.onended = () => void audio.close();
  tone.start();
  tone.stop(audio.currentTime + 0.36);
}
