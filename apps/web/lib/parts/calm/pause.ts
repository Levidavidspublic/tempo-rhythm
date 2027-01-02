export const minutes = [1, 3, 5, 10] as const;
export type Minutes = typeof minutes[number];

export const guides = {
  Settle: [
    "Find a place for your hands to rest.",
    "Feel the weight of one hand.",
    "Let your breath move at its own pace.",
    "Look around. Pick one colour to take with you.",
  ],
  "Before a hard thing": [
    "Think of the moment just before you begin.",
    "Find something steady to lean on.",
    "Choose one thing you can ask for, like a little more time.",
    "Take that first step when you feel ready.",
  ],
  "After an argument": [
    "If you can, give yourself some space.",
    "Notice where your feet meet the ground.",
    "You can leave the next reply for later.",
    "What would feel kind to you right now?",
  ],
  "Too much noise": [
    "If it feels safe, move away from one sound.",
    "Try covering your ears if that helps.",
    "Let your eyes rest on a still spot.",
    "You can stay here a little longer.",
  ],
  "Cannot start": [
    "Pick just one thing you want to do.",
    "What would you need within reach?",
    "Picture a tiny start, like opening a book.",
    "You can do just that much and pause again.",
  ],
  "Cannot sleep": [
    "You can rest even while you are awake.",
    "Feel the surface beneath you.",
    "Let one part of your body get heavy.",
    "There is nothing to finish here. Rest as long as you like.",
  ],
} as const;
export type Guide = keyof typeof guides;

// Leave quiet time after every line. Longer pauses give each cue more room.
export function cue(guide: Guide, length: Minutes, seconds: number) {
  const total = length * 60;
  const lines = guides[guide];
  const index = Math.floor(Math.max(0, seconds) * lines.length / total);
  return { words: lines[index] ?? null, left: Math.max(0, total - Math.floor(seconds)) };
}

export const planTitle = "My sensory plan";
const start = "What helps me\n";
const divider = "\n\nWhat does not help\n";
export function planBody(yes: string, no: string) {
  return start + yes + divider + no;
}

export function readPlan(body: string) {
  if (!body.startsWith(start)) return;
  const parts = body.slice(start.length).split(divider);
  if (parts.length === 2) return { yes: parts[0], no: parts[1] };
}
