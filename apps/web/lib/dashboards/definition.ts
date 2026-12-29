import { z } from "zod";
import { styles } from "./styles";

// Only references to Tempo data. No expressions, URLs, markup or renderer names.
export const sources = {
  number: ["open", "minutes", "cards"],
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
// A view can only select one existing, owner-scoped data feed.
// Session controls have no data dependency and ignore their host feed.
export const views = {
  line: ["Focus line", "chart", "minutes"],
  bar: ["Focus bars", "chart", "minutes"],
  ring: ["Habit ring", "progress", "habits"],
  heat: ["Check-in heat week", "chart", "checks"],
  number: ["Open task count", "number", "open"],
  progress: ["Weekly progress", "progress", "week"],
  timer: ["Focus timer", "number", "minutes"],
  checklist: ["Today’s checklist", "checklist", "today"],
  kanban: ["Weekly board", "checklist", "week"],
  timeline: ["Today’s timeline", "timeline", "events"],
  habits: ["Habit week", "chart", "checks"],
  mood: ["Mood and energy", "list", "energy"],
  knob: ["Focus dial", "number", "minutes"],
  stepper: ["Round counter", "number", "minutes"],
  picker: ["Task picker", "list", "energy"],
  countdown: ["Countdown", "number", "minutes"],
  calendar: ["Calendar strip", "calendar", "events"],
  flash: ["Flash cards", "list", "cards"],
  quiz: ["Quick quiz", "list", "cards"],
  table: ["Goal table", "list", "goals"],
  note: ["Latest note", "note", "notes"],
  link: ["Project link", "list", "projects"],
  compare: ["Before and after", "chart", "minutes"],
  decide: ["Decision helper", "checklist", "open"],
  breathe: ["Breathing pace", "number", "minutes"],
  bestRun: ["Best run this week", "chart", "checks"],
} as const satisfies Record<
  string,
  { [K in Kind]: readonly [string, K, (typeof sources)[K][number]] }[Kind]
>;
export type View = keyof typeof views;
export const viewNames = Object.keys(views) as View[];
export function artifact(view: View): Block {
  const [, kind, source] = views[view];
  return { kind, source, settings: { view, limit: 7 } } as Block;
}
export type Block = {
  [K in Kind]: {
    kind: K;
    source: (typeof sources)[K][number];
    settings: { limit: number; view?: View };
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
    settings: z.strictObject({
      view: z.enum(viewNames).optional(),
      limit: z.number().int().min(1).max(12),
    }),
  })
  .refine((b) => (sources[b.kind] as readonly string[]).includes(b.source))
  .refine(
    ({ settings: { view }, kind, source }) =>
      !view || (views[view][1] === kind && views[view][2] === source)
  )
  .transform((b) => b as Block);
// Coach output is a single catalog entry. It cannot change a board name,
// choose a destination or supply a write action.
export function proposedView(value: unknown): View | null {
  return block.safeParse(value).data?.settings.view ?? null;
}
const definition = z.strictObject({
  name: plain(60),
  purpose: plain(150),
  style: z.string().transform((key) =>
    Object.hasOwn(styles, key) ? key as keyof typeof styles : "indigo"
  ).optional(),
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
