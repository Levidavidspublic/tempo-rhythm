import { type CardId, parseCards, type Preset, presets } from "./catalogue";

export type Layout = {
  version: number;
  preset: Preset;
  orders: Partial<Record<Preset, readonly CardId[]>>;
  cards: readonly CardId[];
};
export const initial: Layout = {
  version: 0,
  preset: "calm",
  orders: {},
  cards: presets.calm.cards,
};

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

export function parseLayout(value: unknown): Layout | null {
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).length !== 3 ||
    !("preset" in value) ||
    !("orders" in value) ||
    !("version" in value)
  )
    return null;
  const { preset, orders, version } = value;
  if (
    typeof preset !== "string" ||
    !Object.hasOwn(presets, preset) ||
    !orders ||
    typeof orders !== "object" ||
    Array.isArray(orders) ||
    typeof version !== "number" ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    version > 2147483647
  )
    return null;
  const parsed: Layout["orders"] = {};
  for (const [name, raw] of Object.entries(orders)) {
    if (!Object.hasOwn(presets, name)) return null;
    const cards = parseCards(raw);
    const allowed = presets[name as Preset].cards;
    if (!cards || cards.length !== allowed.length || !allowed.every((id) => cards.includes(id)))
      return null;
    parsed[name as Preset] = cards;
  }
  return choose({ ...initial, version, orders: parsed }, preset);
}

export function snapshot({ preset, orders, version }: Layout) {
  return { preset, orders, version };
}
