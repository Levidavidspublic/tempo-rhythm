import { type Card, mix, ready, sequence } from "./cards";

const examples = [
  { front: "Build a question", back: "Where do the swallows sleep?" },
  { front: "Area of a triangle", back: "Area = base × height ÷ 2" },
  { front: "A line about rain", back: "Rain taps on the window." },
];
const words = (c: Card) => c.back.trim().split(/\s+/);

export default function build(items: Card[]) {
  const own = mix(items).filter(c => !c.back.includes("\n") && c.back.length <= 120 &&
    words(c).length >= 3 && words(c).length <= 9);
  const deck = (own.length ? own : examples).slice(0, 3);
  return ready(deck.flatMap(c => sequence(c, words(c))), deck);
}
