import { type Card, mix, pairs, ready, unique } from "./cards";

export default function mistake(items: Card[]) {
  const own = unique(items);
  const deck = own.length >= 3 ? own : mix(pairs);
  const pair = (a: Card, b = a) => a.front + " — " + b.back;
  return ready(deck.map((card, i) => {
    const [other, ...rest] = mix(deck.filter((_, j) => i !== j));
    const answer = pair(card, other);
    return { prompt: "Which pair changed?", card, answer, hint: pair(card),
      choices: mix([answer, ...rest.slice(0, 2).map(c => pair(c))]) };
  }), deck);
}
