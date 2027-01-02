import type { Card, Move } from "./cards";

export const games = [
  { title: "Match pairs", rule: "Pick the answer that goes with each card.", load: () => import("./match") },
  { title: "Put in order", rule: "Pick each step or date from first to last.", load: () => import("./order") },
  { title: "Build a line", rule: "Pick the next word or symbol to build the answer.", load: () => import("./build") },
  { title: "Find the mistake", rule: "Pick the pair that differs from its card.", load: () => import("./mistake") },
  { title: "Sort stones", rule: "Put each stone in the bowl with the same shape.", load: () => import("./stones") },
];

export type Turn = { index: number; hard: Card[]; message: string };
export const first: Turn = { index: 0, hard: [], message: "" };
export function play(turn: Turn, move: Move, choice?: string): Turn {
  const correct = choice === move.answer;
  const hard = !correct && move.card && !turn.hard.includes(move.card)
    ? [...turn.hard, move.card] : turn.hard;
  if (!correct && choice !== undefined) {
    return { ...turn, hard, message: move.stone ? "Try another bowl." :
      move.hint ? "Look again. The card says " + move.hint : "Try another, or show the answer." };
  }
  return {
    index: turn.index + 1, hard,
    message: move.hint ? "The card says " + move.hint : !correct ? "Answer: " + move.answer : "",
  };
}

export const stopAfter = 3;
