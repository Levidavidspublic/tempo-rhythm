import { type Card, mix, pairs, ready, unique } from "./cards";

export default function mistake(items: Card[]): ReturnType<typeof ready> {
  const own = unique(items);
  const deck = own.length >= 3 ? own : mix(pairs);
  const pair = (a: Card, b = a) => a.front + " — " + b.back;
  const originals = new Set(items.map(card => pair(card)));
  const moves = deck.flatMap(card => {
    const others = mix(deck.filter(c => c !== card));
    const other = others.find(c => !originals.has(pair(card, c)));
    if (!other) return [];
    const rest = others.filter(c => c !== other);
    const answer = pair(card, other);
    return { prompt: "Which pair changed?", card, answer, hint: pair(card),
      choices: mix([answer, ...Array.from(new Set(rest.map(c => pair(c)))).slice(0, 2)]) };
  });
  return moves.length ? ready(moves, deck) : mistake([]);
}
