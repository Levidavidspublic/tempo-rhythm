/** Sentence -> its file. `sum` names the file and goes stale with one changed letter or another voice. */
export type Recording = {
  sum: string;
  /** Which of the takes was kept. The same number gives the same sound again. */
  take?: number;
  /** sha256 of the sound file. */
  file: string;
  /** How far the mouth is open: one sign from 0 to z for every 40 milliseconds of the file. */
  mouth: string;
};
/** Everything about the voice is in this index and the sound files. Another voice: another index and other files. */
export type Recordings = { voice: string; files: Record<string, Recording> };

export const sumOf = (voice: string, sentence: string, sha256: (text: string) => string) => sha256(voice + "\n" + sentence).slice(0, 12);
export const addressOf = (recording: Recording) => `/guide/voice/${recording.sum}.mp3`;
/** As loudness() gives it for a sound that can be read. */
export const mouthLine = (recording: Recording) => [...recording.mouth].map((sign) => Number.parseInt(sign, 36) / 35);
