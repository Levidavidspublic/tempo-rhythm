import { studyRow, type Card, type Cards } from "./cards";

type Study = {
  add: (card: Card) => Promise<string>;
  mark: (id: string, review: boolean) => Promise<unknown>;
  remove: (id: string, example: Card) => Promise<unknown>;
};

/** Session mirror. A new Study visit reads fresh rows. Undo owns only this round's changes. */
export function studyCards(items: Card[], study: Study): Cards {
  const changes = new Map<Card, () => Promise<void>>();
  let ready = Promise.resolve();
  function queue<T>(work: () => Promise<T>) {
    const next = ready.then(work);
    ready = next.then(() => {}, () => {});
    return next;
  }
  return {
    items,
    practiceAgain: card => queue(async () => {
      const row = studyRow(items, card);
      if (row?.id) {
        if (row.review) return false;
        const id = row.id;
        await study.mark(id, true);
        row.review = true;
        changes.set(card, async () => {
          await study.mark(id, false);
          row.review = false;
        });
      } else if (!card.id) {
        const id = await study.add(card);
        const added = { ...card, id, review: true };
        items.push(added);
        changes.set(card, async () => {
          await study.remove(id, added);
          items.splice(items.indexOf(added), 1);
        });
      } else throw new Error("Missing card");
      return true;
    }),
    undo: card => queue(async () => {
      await changes.get(card)?.();
      changes.delete(card);
    }),
  };
}
