import { type Card, mix, pairs, ready, unique } from "./cards";

export default function match(items: Card[]) {
  const own = unique(items);
  const deck = own.length >= 2 ? own : mix(pairs);
  return ready(deck.map(card => ({
    prompt: card.front, card, answer: card.back,
    choices: mix([card, ...mix(deck.filter(c => c !== card)).slice(0, 3)]).map(c => c.back),
  })), deck);
}
