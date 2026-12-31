import { isMedicineTask } from "../../ai/dose";

export const lengths = ["1 minute", "5 minutes", "15 minutes"] as const;
export type Length = (typeof lengths)[number];
export const questions = [
  [
    "1 minute",
    "look",
    "Letters",
    "Which of these is easiest to read?",
    ["Normal", "Bigger", "Bigger with easier letters"],
  ],
  [
    "1 minute",
    "tone",
    "Tone",
    "How should Tempo talk to you?",
    ["Gentle", "Like a friend", "Direct"],
  ],
  ["1 minute", "task", "Today", "What is one thing on your mind right now?", []],
  [
    "5 minutes",
    "mode",
    "Day view",
    "How much do you want to see?",
    ["Simple", "Standard", "Advanced"],
  ],
  [
    "5 minutes",
    "motion",
    "Movement and sound",
    "Should things move or make sounds?",
    [
      "Like my device, sounds off",
      "Still and quiet",
      "Like my device, sounds on",
      "Still with sounds",
    ],
  ],
  ["5 minutes", "name", "Name", "What should Tempo call you?", []],
  [
    "5 minutes",
    "quiet",
    "Quiet time",
    "When should Tempo be quiet?",
    ["22:00 – 07:00", "21:00 – 08:00", "23:00 – 06:00"],
  ],
  [
    "5 minutes",
    "first",
    "Messages",
    "May Tempo write to you first?",
    ["No", "In the morning", "In the evening", "Both"],
  ],
  [
    "5 minutes",
    "top",
    "Daily list",
    "How many things do you want to see for one day?",
    ["1", "3", "5", "All"],
  ],
  [
    "5 minutes",
    "small",
    "First step",
    "Your thing from the start: shall we make it small?",
    ["Yes", "Smaller", "No"],
  ],
  [
    "15 minutes",
    "hard",
    "Suggested help",
    "What is often hard for you?",
    [
      "Starting",
      "Stopping",
      "Time",
      "Remembering",
      "Reading",
      "Writing",
      "Too much noise",
      "Planning",
      "People and talks",
      "Sleep",
    ],
  ],
  [
    "15 minutes",
    "helps",
    "Calm card",
    "What has helped you before?",
    ["A list", "A timer", "Somebody beside me", "Music", "Moving", "A deadline", "Small rewards"],
  ],
  [
    "15 minutes",
    "skills",
    "My skills",
    "Do you want to look at your strengths and what helps you?",
    ["Everyday questions", "Bring my own report", "Not now"],
  ],
  [
    "15 minutes",
    "areas",
    "Life areas",
    "Which parts of life do you want help with?",
    ["Home", "Health", "Study", "Work", "Money and papers", "Writing"],
  ],
  [
    "15 minutes",
    "read",
    "Sources",
    "What may Tempo read when it helps you?",
    ["Tasks", "Calendar", "Pages", "Journal", "Memory", "Only what I write now"],
  ],
  ["15 minutes", "focus", "Focus and rest", "How long do you like to focus, and to rest?", []],
  ["15 minutes", "games", "Games", "Do you like games?", ["No", "A little", "Yes"]],
  [
    "15 minutes",
    "connect",
    "Connections",
    "Do you want to connect something?",
    ["A calendar", "My own AI key", "My own agents", "Nothing"],
  ],
] as const;
export type Key = (typeof questions)[number][1];
export type Sheet = {
  length: Length;
  answers: Partial<Record<Key, string | null>>;
  draft?: { key: Key; text: string };
};
export type Snapshot = {
  revision: number;
  sheet: Sheet | null;
  taskId?: string | null;
  quiet?: boolean;
  existing?: Partial<Record<Key, string>>;
};
export const included = (length: Length) =>
  questions.filter(([l]) => lengths.indexOf(l) <= lengths.indexOf(length));
/** A medicine stays one thing. It gets no steps and nobody asks to make it small. */
export const divisible = (task?: string | null) => !!task && !isMedicineTask(task);
export const pending = (s: Sheet) =>
  included(s.length).filter(
    ([, k]) => !(k in s.answers) && (k !== "small" || divisible(s.answers.task))
  );
export function answer(s: Sheet, key: Key, value: string | null): Sheet {
  const answers = { ...s.answers, [key]: value };
  if (key === "task" && !divisible(value)) delete answers.small;
  return { length: s.length, answers };
}
export const multi = (k: Key) => ["hard", "helps", "areas", "read"].includes(k);
export const limit = (k: Key) => (k === "name" ? 80 : k === "task" ? 240 : 600);
export const steps = (tiny: boolean) =>
  tiny
    ? [
        "Put one thing you need within reach.",
        "Try just the first movement.",
        "Pause and see how it feels.",
      ]
    : ["Get what you need.", "Try the first part for two minutes.", "Check what is left."];
export const focusOptions = [
  "5 minutes",
  "10 minutes",
  "15 minutes",
  "25 minutes",
  "50 minutes",
  "No end",
];
export const breaks = ["None", "3 minutes", "5 minutes", "10 minutes"];
export const standard: Record<Key, string> = {
  look: "Normal",
  tone: "Like a friend",
  task: "",
  mode: "Simple",
  motion: "Like my device, sounds off",
  name: "",
  quiet: "22:00 – 07:00",
  first: "No",
  top: "3",
  small: "No",
  hard: "",
  helps: "",
  skills: "Not now",
  areas: "Home, Health, Work, Study",
  read: "Tasks, Calendar, Pages, Memory",
  focus: "15 minutes / 5 minutes",
  games: "No",
  connect: "Nothing",
};
const record = (o: unknown): o is Record<string, unknown> =>
  !!o && typeof o === "object" && !Array.isArray(o);
export function acceptable(k: Key, text: string) {
  if (
    !text.trim() ||
    text.length > limit(k) ||
    text.includes("\0") ||
    /[\uD800-\uDFFF]/u.test(text)
  )
    return false;
  if (["task", "name", "helps", "areas"].includes(k)) return true;
  if (k === "quiet") {
    const [from, to] = text.split(" – ");
    return /^(?:[01]\d|2[0-3]):[0-5]\d – (?:[01]\d|2[0-3]):[0-5]\d$/.test(text) && from !== to;
  }
  if (k === "focus") return focusOptions.some((t) => breaks.some((b) => text === t + " / " + b));
  const choices: readonly string[] = questions.find((q) => q[1] === k)![4];
  return (
    (multi(k) ? text.split(", ") : [text]).every((v) => choices.includes(v)) &&
    !(k === "read" && text.includes("Only") && text.includes(","))
  );
}
export function valid(s: unknown): s is Sheet {
  if (!record(s) || !lengths.some((l) => l === s.length) || !record(s.answers)) return false;
  const isKey = (k: unknown): k is Key => questions.some((q) => q[1] === k);
  const d = s.draft;
  return (
    Object.keys(s).every((k) => ["answers", "length", "draft"].includes(k)) &&
    Object.entries(s.answers).every(
      ([k, v]) => isKey(k) && (v === null || (typeof v === "string" && acceptable(k, v)))
    ) &&
    (d === undefined ||
      (record(d) &&
        Object.keys(d).length === 2 &&
        isKey(d.key) &&
        typeof d.text === "string" &&
        d.text.length <= limit(d.key) &&
        !d.text.includes("\0") &&
        !/[\uD800-\uDFFF]/u.test(d.text)))
  );
}
const shelves: Record<string, string> = {
  Starting: "starting",
  Stopping: "starting",
  Time: "planning",
  Remembering: "planning",
  Reading: "reading and writing",
  Writing: "reading and writing",
  "Too much noise": "feelings and calm",
  Planning: "planning",
  "People and talks": "people and talks",
  Sleep: "sleep and rest",
};
export function settings(key: Key, value: string | null, paid = false): Record<string, unknown> {
  const v = value ?? standard[key],
    list = v ? v.split(", ") : [];
  switch (key) {
    case "look":
      return {
        "LOOK-SIZE": v === "Normal" ? 18 : 22,
        "LOOK-FONT": v.includes("easier") ? "letters made for easier reading" : "Tempo letters",
      };
    case "tone":
      return { "AI-ALL-TONE": v === "Gentle" ? 2 : v === "Direct" ? 8 : 5 };
    case "task":
      return {};
    case "mode":
      return { "MODE-LEVEL": v.toLowerCase() };
    case "motion":
      return {
        "LOOK-MOTION": v.startsWith("Still") ? "off" : "like my device",
        "SOUND-ALL": v.endsWith("on") || v.endsWith("sounds") ? "on" : "off",
      };
    case "name":
      return { "ME-NAME": v };
    case "quiet":
      return { "REM-QUIETFROM": v.split(" – ")[0], "REM-QUIETTO": v.split(" – ")[1] };
    case "first":
      return {
        "AI-FIRST-ON": v === "No" ? "off" : "on",
        "REM-MORNING": v === "Both" || v === "In the morning" ? "08:30" : "off",
        "REM-EVENING": v === "Both" || v === "In the evening" ? "20:30" : "off",
        "REM-MAX": v === "Both" ? 2 : 1,
      };
    case "top":
      return { "DAY-TOP": v.toLowerCase() };
    case "small":
      return v === "Smaller" ? { "SMALL-SIZE": 5 } : {};
    case "hard":
      return {
        "SKILLS-SHELF": value
          ? [...new Set(list.map((t) => shelves[t]))]
          : ["starting", "planning"],
        "MODE-MENU": value
          ? [
              "Today",
              "Coach",
              "Tasks",
              ...(list.includes("Time") ? ["Calendar"] : []),
              ...(list.includes("Writing") ? ["Pages"] : []),
            ]
          : ["Today", "Coach", "Brain dump", "Tasks", "Calendar", "Pages"],
      };
    case "helps":
      return { "CALM-CARD": list };
    // An interest in an assessment cannot count as consent to share or keep it.
    case "skills":
      return {
        "AI-SKILL-ON": "off",
        "SKILLS-LIST": "off",
        "ASSESS-SHARE": "off",
        "PRIV-HEALTH": "ask me each time",
      };
    case "areas":
      return {
        "ME-AREAS": list,
        ...(paid
          ? {
              "ROOM-KIND": list.map((t) =>
                ["home", "health", "study", "work", "money and papers", "writing"].includes(
                  t.toLowerCase()
                )
                  ? t.toLowerCase()
                  : "my own"
              ),
            }
          : {}),
      };
    case "read":
      return {
        "AI-ALL-READ": list.map((v) => v.toLowerCase()),
        "AI-ALL-KEEP": "only what I say yes to",
      };
    case "focus":
      return {
        "FOCUS-LEN": v.split(" / ")[0].toLowerCase(),
        "FOCUS-BREAK": v.split(" / ")[1].toLowerCase(),
      };
    case "games":
      return {
        "GAME-ON": v === "No" ? "off" : "on",
        "GAME-JOURNEY": v === "Yes" ? "coast road" : "no journey",
      };
    case "connect":
      return { "CON-CAL": "none", "AI-KEY-ADD": "none", ...(paid ? { "CON-AGENTS": "none" } : {}) };
  }
}
export function contract(sheet: Sheet, paid = false) {
  const result: Record<string, unknown> = { "MODE-LEVEL": "simple" };
  for (const [, key] of questions)
    // A medicine is never made small, whatever an older sheet still holds.
    if (key in sheet.answers && (key !== "small" || divisible(sheet.answers.task)))
      Object.assign(result, settings(key, sheet.answers[key] ?? null, paid));
  return result;
}

export type Visits = {
  day?: string;
  count?: number;
  since?: string;
  stage?: string;
  offered?: string;
  /** The day of an invitation that nobody has answered yet. */
  open?: string;
  no?: number;
};
export function offer(
  previous: Visits,
  day: string,
  minutes: number,
  sheet: Sheet | null,
  rest = false
) {
  const visits = { ...previous, day, count: (previous.count ?? 0) + Number(previous.day !== day) };
  const [from, to] = (sheet?.answers.quiet ?? standard.quiet)
    .split(" – ")
    .map((h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3)));
  const stage = sheet?.length ?? "new";
  if (visits.stage !== stage) {
    visits.stage = stage;
    visits.since = day;
  }
  const waiting = previous.offered === stage && previous.open === day;
  if (
    (previous.offered === stage && !waiting) ||
    rest ||
    minutes >= from ||
    minutes < to ||
    (previous.no ?? 0) >= 2 ||
    (sheet && (sheet.draft || pending(sheet).length))
  )
    return { visits, show: false };
  const elapsed = (Date.parse(day) - Date.parse(visits.since ?? day)) / 86400000;
  const show =
    waiting ||
    stage === "new" ||
    (stage === "1 minute" ? visits.count >= 3 : elapsed >= (stage === "5 minutes" ? 7 : 90));
  if (show) {
    visits.offered = stage;
    visits.since = day;
  } else visits.since ??= day;
  return { visits, show };
}
