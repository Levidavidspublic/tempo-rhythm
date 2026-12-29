export type Card = { id?: string; front: string; back: string; review?: boolean };
export interface Cards {
  items: Card[];
  practiceAgain(card: Card): Promise<boolean>;
  undo(card: Card): Promise<void>;
}

export function studyRow(items: Card[], card: Card) {
  return items.find(c => card.id ? c.id === card.id :
    c.front === card.front && c.back === card.back);
}

export const pairs: Card[] = [
  ["A group of fish", "School"], ["A group of birds", "Flock"],
  ["A group of bees", "Swarm"], ["A group of wolves", "Pack"],
  ["A group of lions", "Pride"], ["A group of dolphins", "Pod"],
].map(([front, back]) => ({ front, back }));

export function exampleCards(): Cards {
  const items = pairs.map(card => ({ ...card }));
  return {
    items,
    async practiceAgain(card) {
      if (card.review) return false;
      card.review = true;
      return true;
    },
    async undo(card) { card.review = false; },
  };
}

export type Move = {
  prompt: string;
  choices: string[];
  answer: string;
  card?: Card;
  hint?: string;
  stone?: boolean;
};
export function mix<T>(items: T[]) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function unique(items: Card[]) {
  const fronts = new Set<string>();
  const backs = new Set<string>();
  return mix(items).filter(({ front, back }) => {
    const a = front.trim(), b = back.trim();
    if (!a || !b || fronts.has(a) || backs.has(b) || b.length > 120 || a.length > 120) return false;
    fronts.add(a);
    backs.add(b);
    return true;
  }).slice(0, 8);
}

export function sequence(card: Card, pieces: string[]): Move[] {
  return pieces.map((answer, i) => ({
    prompt: [card.front, pieces.slice(0, i).join(" · ")].filter(Boolean).join("\n"),
    choices: mix([...new Set(pieces.slice(i))]),
    answer, card,
  }));
}
export function ready(moves: Move[], examples: Card[]) {
  return { moves, examples: examples.length > 0 && !examples[0].id };
}
