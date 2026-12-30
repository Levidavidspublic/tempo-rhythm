export type Source = { title: string; text: string };
export type Step = {
  title: string;
  explain: string;
  board: string;
  short: string;
  example: string;
  hint: string;
  question: string;
  answer: string;
  place?: string;
};
export type Model = (topic: string, source?: Source) => Step[];
export type Board = (drawing: string) => string;
export type Speaker = (words: string) => void;
export type Face = (resting: boolean) => string;

export const notebook: Source = {
  title: "A garden notebook",
  text: "Roots take in water from the soil.\nLeaves use light to make sugar.\nFlowers attract bees with nectar.",
};
export const board: Board = drawing => drawing;
export const face: Face = resting => resting ? "Resting" : "Tutor";
export const speaker: Speaker = words => {
  window.speechSynthesis.cancel();
  const voice = window.speechSynthesis.getVoices().find(v => v.localService && v.lang.startsWith("en"));
  if (!voice) throw Error("No local voice");
  const line = new SpeechSynthesisUtterance(words);
  line.voice = voice;
  window.speechSynthesis.speak(line);
};
