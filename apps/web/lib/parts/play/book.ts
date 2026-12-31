import { z } from "zod";

export const roads = [
  "Coast road",
  "Mountain path",
  "Night train",
  "Garden",
  "No journey",
] as const;
export const kinds = [
  "step",
  "done",
  "focus",
  "habit",
  "pause",
  "rest",
  "help",
  "smaller",
] as const;
export type Kind = (typeof kinds)[number];
export const names: Record<Kind, string> = {
  step: "A first step",
  done: "A finished task",
  focus: "A minute or more of focus",
  habit: "A habit",
  pause: "A pause, breath or walk",
  rest: "A planned rest day",
  help: "Asking for everyday help",
  smaller: "A task made smaller or set aside",
};
export const ids = {
  on: "GAME-ON",
  road: "GAME-JOURNEY",
  stamps: "GAME-STAMPS",
  count: "GAME-COUNT",
  numbers: "GAME-NUMBERS",
  party: "GAME-PARTY",
  sound: "GAME-SOUND",
  remind: "GAME-REMIND",
  stop: "GAME-STOP",
  today: "GAME-HIDEFROM",
  reset: "GAME-RESET",
} as const;
// GAME-02 is reserved. No sharing or friend records in GAME-01.
export type Later = "GAME-TEAM" | "GAME-TEAMSEE";
const day = z.iso.date();
const stamp = z.strictObject({
  id: z.string().min(1).max(128),
  kind: z.enum(kinds),
  day,
  word: z.string().max(80).optional(),
  hidden: z.boolean().optional(),
});
export type Stamp = z.infer<typeof stamp>;
const settings = z.strictObject({
  on: z.boolean(),
  road: z.enum(roads),
  stamps: z.boolean(),
  count: z.array(z.enum(kinds)).max(kinds.length),
  numbers: z.boolean(),
  party: z.boolean(),
  sound: z.boolean(),
  remind: z.boolean(),
  stop: z.union([z.literal(3), z.literal(5), z.literal(8)]),
  today: z.boolean(),
});
export type Settings = z.infer<typeof settings>;
export const defaults: Settings = {
  on: false,
  road: "Coast road",
  stamps: true,
  count: ["step", "done", "pause", "rest"],
  numbers: false,
  party: true,
  sound: false,
  remind: false,
  stop: 5,
  today: false,
};
export const book = z.strictObject({
  settings,
  stamps: z.array(stamp),
  started: day.optional(),
  since: z.number().optional(),
  rest: day.optional(),
  quiet: day.optional(),
  asked: z.boolean(),
  lastVisit: day.optional(),
  lastMessage: day.optional(),
  start: z.int().nonnegative(),
  pages: z.array(z.enum(roads)),
});
export type Book = z.infer<typeof book>;
export const empty: Book = { settings: defaults, stamps: [], asked: false, start: 0, pages: [] };
export const snapshot = z.strictObject({ version: z.int().nonnegative(), data: book });
export type Snapshot = z.infer<typeof snapshot>;
export const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("read") }),
  z.strictObject({ op: z.literal("save"), ...snapshot.shape }),
  z.strictObject({ op: z.literal("reset"), version: snapshot.shape.version }),
]);
export type Command = z.infer<typeof command>;
export const decode = (value: unknown): Snapshot => snapshot.parse(value);
