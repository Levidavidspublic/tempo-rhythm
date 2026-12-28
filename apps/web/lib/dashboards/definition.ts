import { z } from "zod";

// Only references to Tempo data. No expressions, URLs, markup or renderer names.
export const sources = {
  number: ["open", "minutes", "late", "cards"],
  list: ["projects", "goals", "energy", "cards", "late"],
  checklist: ["today", "week", "launch", "late", "open"],
  progress: ["habits", "week", "launch"],
  chart: ["minutes", "checks"],
  timeline: ["events"],
  calendar: ["events"],
  needs: ["approvals"],
  agent: ["agents"],
  note: ["notes"],
  artifact: ["artifacts"],
} as const;
export type Kind = keyof typeof sources;
export type Source = (typeof sources)[Kind][number];
export type Block = {
  [K in Kind]: {
    kind: K;
    source: (typeof sources)[K][number];
    settings: { limit: number };
  };
}[Kind];
const plain = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine(
      (s) =>
        s.trim().length > 0 &&
        !/[<>\p{Cc}\p{Cf}]|(?:java|vb)script\s*:|data\s*:|\bon\w+\s*=|\b(?:eval|alert|Function)\s*\(/iu.test(
          s
        )
    );
const block = z
  .strictObject({
    kind: z.enum(Object.keys(sources) as Kind[]),
    source: z.string(),
    settings: z.strictObject({ limit: z.number().int().min(1).max(12) }),
  })
  .refine((b) => (sources[b.kind] as readonly string[]).includes(b.source))
  .transform((b) => b as Block);
const definition = z.strictObject({
  name: plain(60),
  purpose: plain(150),
  layout: z.enum(["columns", "stack"]),
  blocks: z.array(block).min(1).max(12),
});
export type Dashboard = z.infer<typeof definition>;
export function checked(value: unknown): Dashboard | null {
  try {
    if (new TextEncoder().encode(JSON.stringify(value)).length > 8192) return null;
    return definition.safeParse(value).data ?? null;
  } catch {
    return null;
  }
}

export function move(blocks: Block[], index: number, by: -1 | 1) {
  const to = index + by;
  if (!blocks[index] || !blocks[to]) return blocks;
  const copy = blocks.slice();
  copy.splice(to, 0, ...copy.splice(index, 1));
  return copy;
}

export type Draft = { current: Dashboard; past: Dashboard[] };
export function revise(draft: Draft, next?: Dashboard): Draft {
  const { current, past } = draft;
  if (next) return { current: next, past: [...past.slice(-99), current] };
  return past.length ? { current: past[past.length - 1], past: past.slice(0, -1) } : draft;
}

export type Saved = { undoable?: boolean; id: string; version: number; definition: Dashboard };
export type Pending = {
  id: string;
  origin: "coach" | "rooms";
  agent?: string;
  definition: Dashboard;
  target: string | null;
};
export type Library = { boards: Saved[]; pending: Pending[]; artifacts: unknown[] };
