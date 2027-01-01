import { describe, expect, test } from "bun:test";
import { exampleCards, type Card } from "../../apps/web/lib/parts/games/cards";
import { first, games, play, stopAfter } from "../../apps/web/lib/parts/games/round";

describe("small games", () => {
  for (const game of games) {
    test(game.title + " has a playable example and no dead ends", async () => {
      const make = (await game.load()).default;
      const { moves } = make([]);
      expect(moves.length).toBeGreaterThanOrEqual(6);
      let turn = first;
      for (const move of moves) {
        expect(move.choices.filter(c => c === move.answer)).toHaveLength(1);
        expect(new Set(move.choices).size).toBe(move.choices.length);
        turn = play(turn, move, move.answer);
      }
      expect(turn.index).toBe(moves.length);
      expect(turn.hard).toEqual([]);
    });
  }

  test("order and build preserve the author's order, dates, duplicates and Hebrew", async () => {
    const card = { id: "my", front: "תאריך", back: "1998\n2000\n2026" };
    for (const [index, back] of [[1, card.back], [2, "א + א = ב"]] as const) {
      const make = (await games[index].load()).default;
      const round = make([{ ...card, back }]);
      expect(round.examples).toBe(false);
      expect(round.moves.map(m => m.answer)).toEqual(back.split(/\s/));
    }
  });

  test("wrong choices stay put, hints flag only once and undo can restore the old turn", async () => {
    const cards = exampleCards();
    const [move] = (await games[0].load()).default(cards.items).moves;
    const retry = play(first, move, "other");
    expect(retry.index).toBe(0);
    expect(play(retry, move).hard).toEqual([move.card as Card]);
    expect(first.hard).toEqual([]);
    const card = retry.hard[0];
    const before = card.back;
    await cards.practiceAgain(card);
    expect(card.review).toBe(true);
    await cards.undo(card);
    expect(card.review).toBe(false);
    expect(card.back).toBe(before);
    expect(stopAfter).toBe(3);
  });

  test("a changed pair is the only one with a different answer", async () => {
    const deck = exampleCards().items.map((c, i) => ({ ...c, id: String(i) }));
    const { moves } = (await games[3].load()).default([...deck, deck[0]]);
    const good = deck.map(c => c.front + " — " + c.back);
    for (const move of moves) {
      expect(move.choices.filter(c => !good.includes(c))).toEqual([move.answer]);
      expect(good).toContain(move.hint!);
    }
  });
});

test("Study keeps original words, does not duplicate examples and only undoes its own changes", async () => {
  const { studyCards } = await import("../../apps/web/lib/parts/games/study");
  const calls: string[] = [];
  const cards = studyCards([{ id: "one", front: "Q", back: " A ", review: true }], {
    async add() { calls.push("add"); return "new"; },
    async mark(id, review) { calls.push(id + review); },
    async remove(id) { calls.push("remove " + id); },
  });
  const old = cards.items[0];
  const example = { front: "Q", back: " A " };
  await cards.practiceAgain(example);
  await cards.undo(example);
  expect(calls).toEqual([]);
  old.review = false;
  await cards.practiceAgain(old);
  await cards.undo(old);
  const added = { front: "Q2", back: "A2" };
  expect(await cards.practiceAgain(added)).toBe(true);
  expect(await cards.practiceAgain(added)).toBe(false);
  await cards.undo(added);
  expect(calls).toEqual(["onetrue", "onefalse", "add", "remove new"]);
  expect(cards.items).toEqual([{ id: "one", front: "Q", back: " A ", review: false }]);
});

test("separators inside cards cannot make a changed label correct", async () => {
  const make = (await games[3].load()).default;
  const deck = [{front:"x",back:"original"}, {front:"other",back:"y — z"}, {front:"x — y",back:"z"}];
  const random = Math.random;
  try {
    Math.random = () => 0.99;
    const good = deck.map(c => c.front + " — " + c.back);
    for (const move of make(deck).moves) {
      expect(move.choices.filter(label => !good.includes(label))).toEqual([move.answer]);
    }
  } finally { Math.random = random; }
});

test("overlapping practice calls add one row and undo removes it", async () => {
  const { studyCards } = await import("../../apps/web/lib/parts/games/study");
  const card = { front: "Q", back: "A" };
  let saved = 0;
  const cards = studyCards([], { add: async () => String(++saved), remove: async () => saved--, mark: async () => {} });
  await Promise.all([cards.practiceAgain(card), cards.practiceAgain(card)]);
  expect(cards.items).toHaveLength(1);
  await cards.undo(card);
  expect([saved, cards.items.length]).toEqual([0, 0]);
});
