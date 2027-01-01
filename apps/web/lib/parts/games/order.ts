import { type Card, mix, ready, sequence } from "./cards";

const examples = [
  { front: "Grow a pea", back: "Fill a pot\nPlant a seed\nWater the soil\nSee a shoot\nPick a pod" },
  { front: "Early to late", back: "1890\n1914\n1957\n1969\n2001\n2024" },
  { front: "Send a letter", back: "Write a note\nFold it\nSeal the envelope\nPost it" },
];
const steps = (c: Card) => c.back.split(/\r?\n/).map(s => s.trim()).filter(Boolean);

export default function order(items: Card[]) {
  const own = mix(items).filter(c => {
    const lines = steps(c);
    return lines.length >= 3 && lines.length <= 8 && lines.every(s => s.length <= 70);
  });
  const deck = (own.length ? own : examples).slice(0, 3);
  return ready(deck.flatMap(c => sequence(c, steps(c))), deck);
}
