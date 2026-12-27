import { conversationRoute, crisis } from "../../lib/ai/crisis";

export type Minutes = 1 | 2 | 3;

export function frame(minutes: Minutes, elapsed: number) {
  const seconds = Math.floor(Math.max(0, elapsed) / 1000);
  const left = Math.max(0, minutes * 60 - seconds);
  return {
    cue: left === 0 ? "All done" : seconds % 8 < 4 ? "Breathe in" : "Breathe out",
    remaining: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`,
  };
}

export function turn(text: string, earlier: readonly string[]) {
  if (crisis(text, earlier)) return { kind: "help" } as const;
  const { own } = conversationRoute(text, earlier);
  return own ? { kind: "fixed", text: own } as const : { kind: "next" } as const;
}

export const question = [
  { title: "What’s on your mind?", choices: ["This task", "Something else"] },
  { title: "What would help right now?", choices: ["Some quiet", "One small step"] },
  { title: "What could you do first?", choices: ["Go back to my step", "Decide later"] },
];
