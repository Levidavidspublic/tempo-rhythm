import { concern, conversationRoute } from "../../ai/crisis";
import type { Earlier } from "./earlier";
import { type Card, door, expire } from "./door";
import { isHandle } from "../../../components/rooms/mention";
import {
  RoomNotice,
  type Book,
  type Hours,
  type Space,
  type Policy,
  type Entry,
  allowance,
  check,
  defaults,
  exact,
  hours,
  inputFor,
  local,
  policy,
  safety,
  usual,
} from "./policy";

export const starters = [
  ["Home", "Keep home jobs in one place.", "⌂"],
  ["Work", "Plan the next work day.", "◇"],
  ["Study", "Learn one thing at a time.", "✎"],
  ["Paperwork", "Keep track of forms and money.", "▤"],
  ["Health admin", "Organise appointments and forms.", "✚"],
  ["Main project", "Plan my main work.", "◎"],
  ["Freelance", "Keep client work together.", "◇"],
  ["Side hustle", "Develop a small idea.", "✧"],
  ["Personal", "Look after my own plans.", "○"],
] as const;
export type Room = Space & {
  health?: boolean;
  purpose: string;
  brief: string;
  icon: string;
  colour: string;
  accept: boolean;
  hours?: Hours;
  rules: Record<string, string>;
  tone: string;
  voice: string;
  speed: number;
  aloud: boolean;
  short: boolean;
  steps: number;
  fallback: string;
};
export type Job = {
  id: string;
  from: string;
  to: string;
  asker: string;
  agent: string;
  goal: string;
  at: number;
  status: "Working" | "Stopped" | "Done";
  account: string;
  model: string;
  price: number;
};
export type Log = { room: string; at: number; what: string; details?: string };
export type State = {
  cards: Card[];
  rooms: Room[];
  jobs: Job[];
  history: Log[];
  mode: "Simple" | "Standard" | "Advanced";
  hours: Hours;
};
export function empty(): State {
  return { cards: [], rooms: [], jobs: [], history: [], mode: "Standard", hours: usual };
}
export type Command = { op: string; room?: string; [key: string]: unknown };
export function words(v: unknown, max = 2000) {
  check(typeof v === "string" && v.trim() && v.length <= max, "Check the words and try again.");
  return v.trim();
}
export function find(s: State, id: unknown) {
  const r = s.rooms.find((x) => x.id === id);
  check(r, "That room can't take this now.");
  return r;
}
export function place(r: Room, name: unknown) {
  const a = r.places.find((a) => a.handle === name);
  check(a);
  return a;
}
export function ready(r: Room, handle: string, book: Book, now: number) {
  const a = place(r, handle);
  check(!r.stopped && !a.stopped && !r.archived, "Stopped. Start this room or agent first.");
  check(!r.hours?.rest || !local(r.hours, now).quiet, "Resting until quiet hours end.");
  const p = policy(a.policy ?? r.policy, r.policy);
  return allowance(book, r.id, p, 0);
}
export function stop(s: State, now: number, r?: Room, handle?: string, job?: string) {
  if (handle && r) place(r, handle).stopped = true;
  else if (!job) for (const row of r ? [r] : s.rooms) row.stopped = true;
  for (const j of s.jobs) {
    if (job && j.id !== job) continue;
    if (
      r &&
      !(
        (j.from === r.id && (!handle || j.asker === handle)) ||
        (j.to === r.id && (!handle || j.agent === handle))
      )
    )
      continue;
    if (j.status === "Working") j.status = "Stopped";
  }
  for (const c of s.cards) {
    if (job && c.id !== job) continue;
    if (
      r &&
      !(
        (c.from === r.id && (!handle || c.asker === handle)) ||
        (c.to === r.id && (!handle || c.agent === handle))
      )
    )
      continue;
    if (["Working", "Waiting for your yes", "Has a question", "Done"].includes(c.status))
      c.status = "Stopped";
  }
  s.history.push({
    room: r?.id ?? "*",
    at: now,
    what: "Stopped " + (handle ?? job ?? r?.title ?? "everything"),
  });
}
export function writtenWords(c: Command) {
  return [
    c.text,
    c.goal,
    c.why,
    c.back,
    c.purpose,
    c.title,
    c.name,
    c.brief,
    c.voice,
    c.icon,
    c.handle,
    (c.policy as Policy | undefined)?.model,
  ].filter((v): v is string => typeof v === "string");
}
// Only the exact ambiguous Talk line can be clarified by closing Help.
// Reclassify on the server with recent context, including medicine emergencies.
export function draftSafety(c: Command, recent: string[] = []) {
  const text = writtenWords(c);
  if (
    c.op === "post" &&
    c.kind === "Talk" &&
    text.length === 1 &&
    typeof c.text === "string" &&
    c.dismissed === c.text &&
    concern(c.text, recent) === "maybe"
  )
    return conversationRoute(c.text, recent).own;
  return safety(text, recent);
}
export function submit(
  previous: State,
  c: Command,
  book: Book,
  person: string,
  now = Date.now(),
  earlier?: Earlier[]
) {
  const s = structuredClone(previous);
  const id = () => crypto.randomUUID();
  const { op } = c;
  expire(s, now);
  if (op === "stopAll") {
    stop(s, now);
    return s;
  }
  const recent = s.rooms
    .find((r) => r.id === c.room)
    ?.entries.filter((e) => e.by === "You")
    .slice(-3)
    .map((e) => e.text);
  const fixed = draftSafety(c, op === "post" ? recent : []);
  if (fixed) throw new RoomNotice(fixed);
  if (op === "stop") {
    const r = find(s, c.room);
    stop(s, now, r, c.handle ? words(c.handle) : undefined, c.job ? words(c.job) : undefined);
    return s;
  }
  check(book.plan === 50, "Read and download only.");
  if (op === "mode") {
    check(c.mode === "Simple" || c.mode === "Standard" || c.mode === "Advanced");
    s.mode = c.mode;
    return s;
  }
  if (op === "hours") {
    s.hours = hours(c.hours as Hours);
    return s;
  }
  if (op === "create") {
    check(!c.sealed);
    const title = words(c.title, 120);
    check(!s.rooms.some((r) => r.title === title), "Choose a different name.");
    check(
      s.rooms.filter((r) => !r.archived).length < 5 || c.confirm === true,
      "Five or fewer is easier to follow. Make another?"
    );
    const room = id();
    s.rooms.push({
      id: room,
      health: c.health === true || title === "Health admin",
      title,
      icon: words(c.icon ?? "○", 6),
      purpose: words(c.purpose, 240),
      brief: "",
      colour: "Indigo",
      accept: true,
      policy: defaults,
      places: [{ handle: "lead", display_name: "Lead" }],
      entries: [],
      rules: {},
      tone: "Plain",
      voice: "Usual",
      aloud: false,
      speed: 1,
      short: true,
      steps: 6,
      fallback: "Ask me",
    });
    s.history.push({ room, at: now, what: "Made " + title });
    return s;
  }
  const r = find(s, c.room);
  const log = (what: string, details?: string) =>
    s.history.push({ room: r.id, at: now, what, details });
  check(!r.archived);
  switch (op) {
    case "move": {
      const i = s.rooms.indexOf(r),
        to = Number(c.to);
      check(Number.isInteger(to) && to >= 0 && to < s.rooms.length);
      s.rooms.splice(i, 1);
      s.rooms.splice(to, 0, r);
      log("Moved " + r.title);
      break;
    }
    case "start": {
      if (c.handle) place(r, c.handle).stopped = false;
      else r.stopped = false;
      log("Started " + (c.handle ?? r.title));
      break;
    }
    case "archive":
      stop(s, now, r);
      r.archived = true;
      log("Archived " + r.title);
      break;
    case "add": {
      const handle = words(c.handle, 31);
      check(
        !r.sealed &&
          r.places.length < 6 &&
          isHandle(handle) &&
          !r.places.some((a) => a.handle === handle),
        "Pick a different @name with 2 to 31 small letters or digits. Start with a letter."
      );
      r.places.push({ handle, display_name: words(c.name, 80) });
      log("Added @" + handle);
      break;
    }
    case "remove": {
      const a = place(r, c.handle);
      check(a !== r.places[0]);
      stop(s, now, r, a.handle);
      r.places.splice(r.places.indexOf(a), 1);
      for (const k of Object.keys(r.rules)) if (k.split("/").includes(a.handle)) delete r.rules[k];
      log("Removed @" + a.handle);
      break;
    }
    case "rule": {
      check(c.from !== c.to && ["Work", "Report", "None"].includes(String(c.rule)));
      const key = place(r, c.from).handle + "/" + place(r, c.to).handle;
      r.rules[key] = String(c.rule);
      log("Changed " + key, r.rules[key]);
      break;
    }
    case "policy": {
      const p = policy(c.policy as Policy, c.handle ? r.policy : undefined);
      exact(book, p.account, r.id);
      const target = c.handle ? place(r, c.handle) : r;
      const before = target.policy ?? r.policy;
      if (!c.handle) for (const a of r.places) if (a.policy) policy(a.policy, p);
      if (s.jobs.some((j) => j.status === "Working" && (j.from === r.id || j.to === r.id)))
        stop(s, now, r);
      target.policy = p;
      log(
        "Changed rights and limits for " + (c.handle ?? r.title),
        JSON.stringify({ before, after: p })
      );
      break;
    }
    case "edit": {
      const title = words(c.title, 120);
      check(
        !s.rooms.some((other) => other !== r && other.title === title),
        "Choose a different name."
      );
      r.title = title;
      r.purpose = words(c.purpose, 240);
      r.brief = c.brief ? words(c.brief) : "";
      r.icon = words(c.icon, 6);
      r.colour = words(c.colour, 16);
      r.accept = c.accept === true;
      r.hours = c.hours ? hours(c.hours as Hours) : undefined;
      r.voice = words(c.voice, 80);
      r.short = c.short === true;
      r.tone = words(c.tone, 16);
      r.aloud = c.aloud === true;
      r.speed = Number(c.speed);
      r.steps = Number(c.steps);
      r.fallback = words(c.fallback, 20);
      check(
        r.speed >= 0.5 && r.speed <= 2 && Number.isInteger(r.steps) && r.steps >= 1 && r.steps <= 20
      );
      log("Changed room settings");
      break;
    }
    case "post": {
      const body = words(c.text, 4000);
      check(c.kind === "Tasks" || c.kind === "Talk" || c.kind === "Files");
      const e: Entry = { id: id(), kind: c.kind, text: body, at: now, by: "You" };
      if (e.kind === "Talk" && r.places.length) {
        const handle = body.match(/(?:^|\s)@([a-z0-9-]+)/)?.[1] ?? r.places[0].handle;
        const cost = ready({ ...r, hours: r.hours ?? s.hours }, handle, book, now);
        const context = inputFor(person, r, { person, room: r.id, handle });
        const open = context.find((x) =>
          r.entries.some((item) => item.kind === "Tasks" && !item.done && item.text === x.text)
        );
        e.account = cost.account;
        e.model = cost.model;
        log("@" + handle + " read your message", cost.account + " · " + cost.model + " · $0");
        // Only the person's own words persist. Compute the example response on read.
        e.by = "You";
        r.entries.push(e);
        return Object.assign(s, {
          reply:
            "@" +
            handle +
            " · " +
            (open
              ? "Try one small step on “" + open.text + "”."
              : "What would be a small first step?"),
        });
      }
      r.entries.push(e);
      log("Added " + e.kind);
      break;
    }
    case "import": {
      check(earlier?.length);
      for (const e of earlier) {
        check(!s.rooms.some((x) => x.entries.some((row) => row.id === e.id)), "Already added.");
        r.entries.push({ ...e, by: "You", at: now });
      }
      log("Brought earlier work into the room", earlier.map((e) => e.id).join(", "));
      break;
    }
    case "toggle": {
      const e = r.entries.find((x) => x.id === c.id && x.kind === "Tasks");
      check(e);
      e.done = !e.done;
      log(e.done ? "Finished a job" : "Undid finishing a job", e.text);
      break;
    }
    default:
      return door(s, c, book, now);
  }
  return s;
}
