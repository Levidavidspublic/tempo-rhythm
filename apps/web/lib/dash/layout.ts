import { type CardId, parseCards, type Preset, presets } from "./catalogue";

type Layout = {
  preset: Preset;
  orders: Partial<Record<Preset, readonly CardId[]>>;
  cards: readonly CardId[];
};
export const initial: Layout = { preset: "calm", orders: {}, cards: presets.calm.cards };

export function choose(layout: Layout, name: string): Layout {
  if (!Object.hasOwn(presets, name)) return layout;
  const preset = name as Preset;
  return { ...layout, preset, cards: layout.orders[preset] ?? presets[preset].cards };
}

export function move(layout: Layout, index: number, step: 1 | -1): Layout {
  const cards = [...layout.cards];
  const next = index + step;
  if (!cards[index] || !cards[next]) return layout;
  [cards[next], cards[index]] = [cards[index], cards[next]];
  return { ...layout, cards, orders: { ...layout.orders, [layout.preset]: cards } };
}

export function restore(raw: string | null): Layout {
  if (!raw) return initial;
  try {
    const saved = JSON.parse(raw);
    if (typeof saved?.preset !== "string" || !Object.hasOwn(presets, saved.preset)) return initial;
    const orders: Layout["orders"] = {};
    for (const preset of Object.keys(presets) as Preset[]) {
      const cards = parseCards(saved.orders?.[preset]);
      const allowed = presets[preset].cards;
      if (cards && cards.length === allowed.length && allowed.every((id) => cards.includes(id))) {
        orders[preset] = cards;
      }
    }
    return choose({ ...initial, orders }, saved.preset);
  } catch {
    return initial;
  }
}
