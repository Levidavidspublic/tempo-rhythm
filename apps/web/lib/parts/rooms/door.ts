import { mergeNeedsYou, type NeedsYouItem } from "../../rooms/needs-you";
import { RoomNotice, type Book, type Entry, check, local, safety } from "./policy";
import { type Command, type State, find, place, ready, words } from "./state";

export type Card = {
  id: string;
  from: string;
  to: string;
  asker: string;
  agent: string;
  at: number;
  goal: string;
  why: string;
  back: string;
  items: Entry[];
  account: string;
  model: string;
  price: number;
  version: string;
  answered?: number;
  question?: string;
  answer?: string;
  status:
    | "Waiting for your yes"
    | "Working"
    | "Has a question"
    | "Done"
    | "Stopped"
    | "You said no"
    | "Ran out of time"
    | "Couldn't finish"
    | "Accepted";
};
export function inbox(s: State, existing: NeedsYouItem[] = []) {
  const cards = s.cards.filter((c) =>
    ["Waiting for your yes", "Has a question", "Done", "Couldn't finish"].includes(c.status)
  );
  const rows = mergeNeedsYou(
    cards.map((c) => ({
      id: c.id,
      room_id: c.from,
      reason: "hand-over",
      created_at: new Date(c.at).toISOString(),
      payload: { from: c.asker, to: c.agent, text: c.goal },
    })),
    []
  );
  return [...rows, ...existing].sort(
    (a, b) =>
      Number(b.reason === "hand-over") - Number(a.reason === "hand-over") ||
      (a.created_at ?? "").localeCompare(b.created_at ?? "")
  );
}
export function expire(s: State, now: number) {
  for (const c of s.cards) {
    if (c.status !== "Waiting for your yes" || now < c.at + 72 * 3600000) continue;
    const r = find(s, c.from);
    const h = r.hours ?? s.hours;
    const deadline = c.at + 72 * 3600000;
    // A later quiet period must never reopen an expired card.
    if (local(h, deadline).quiet && local(h, now).quiet) {
      let sameRest = true;
      for (let t = deadline; t < now && t < deadline + 8 * 86400000; t += 60000) {
        if (!local(h, t).quiet) {
          sameRest = false;
          break;
        }
      }
      if (sameRest) continue;
    }
    c.status = "Ran out of time";
    s.history.push({ room: r.id, at: now, what: c.status, details: c.id });
  }
}
function canonical(value: unknown) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]])
        )
      : v
  );
}
function nextHop(items: Entry[]) {
  return items.reduce((highest, e) => Math.max(highest, e.hop ?? 0), 0) + 1;
}
function permits(s: State, c: Card, book: Book, now: number) {
  const a = find(s, c.from),
    b = find(s, c.to);
  check(
    a !== b && !a.sealed && !b.sealed && a.accept && b.accept,
    "That room can't take this now."
  );
  check(nextHop(c.items) <= Math.min(a.steps, b.steps), "Step limit reached. Start a new job.");
  ready({ ...a, hours: a.hours ?? s.hours }, c.asker, book, now);
  const cost = ready({ ...b, hours: b.hours ?? s.hours }, c.agent, book, now);
  const p = place(b, c.agent).policy ?? b.policy;
  check(
    p.suggest.includes("Tasks") && p.read.includes("Tasks"),
    "This agent needs permission to read and suggest tasks."
  );
  return {
    ...cost,
    version: canonical([a.title, b.title, b.policy, p, place(a, c.asker), place(b, c.agent)]),
  };
}
export function result(c: Card) {
  return "@" + c.agent + " suggests starting with one step for “" + c.goal + "”.";
}
export function door(s: State, cmd: Command, book: Book, now: number) {
  const a = find(s, cmd.room);
  const log = (what: string, c: Card) =>
    s.history.push({ room: a.id, at: now, what, details: JSON.stringify(c) });
  if (cmd.op === "offer") {
    const b = find(s, cmd.to);
    const ids = cmd.items;
    check(Array.isArray(ids));
    const items = structuredClone(a.entries.filter((e) => ids.includes(e.id)));
    check(items.length === ids.length);
    const c: Card = {
      id: crypto.randomUUID(),
      from: a.id,
      to: b.id,
      asker: words(cmd.asker),
      agent: words(cmd.agent),
      goal: words(cmd.goal, 240),
      why: words(cmd.why, 500),
      back: words(cmd.back, 500),
      at: now,
      status: "Waiting for your yes",
      items,
      account: "",
      model: "",
      price: 0,
      version: "",
    };
    const warning = safety([c.goal, c.why, c.back, ...items.map((e) => e.text)]);
    if (warning) throw new RoomNotice(warning);
    Object.assign(c, permits(s, c, book, now));
    const today = (t: number) => local(a.hours ?? s.hours, t).day;
    check(
      !s.cards.some(
        (old) =>
          old.from === a.id &&
          old.to === b.id &&
          old.goal === c.goal &&
          (old.status === "Waiting for your yes" ||
            (old.status === "You said no" && today(old.answered ?? old.at) === today(now)))
      ),
      "This was already asked."
    );
    s.cards.push(c);
    log("Asked for a hand-over", c);
    return s;
  }
  const c = s.cards.find((x) => x.id === cmd.id && x.from === a.id);
  check(c, "Already answered");
  const b = find(s, c.to);
  if (cmd.op === "accept") {
    check(c.status === "Done" && !a.stopped && !b.stopped && !b.archived, "Already answered");
    c.status = "Accepted";
    a.entries.push({
      id: c.id,
      kind: "Talk",
      by: "@" + c.agent,
      text: result(c),
      hop: nextHop(c.items),
      at: now,
      account: c.account,
      model: c.model,
    });
    log("Accepted the answer only", c);
    return s;
  }
  if (cmd.op === "finish" || cmd.op === "question" || cmd.op === "answer") {
    const job = s.jobs.find((j) => j.id === c.id);
    check(job?.status === "Working" && permits(s, c, book, now).version === c.version);
    if (cmd.op === "question") {
      check(!c.question && c.status === "Working");
      c.question = words(cmd.text);
      c.status = "Has a question";
    } else if (cmd.op === "answer") {
      check(c.status === "Has a question");
      c.answer = words(cmd.text);
      b.entries.push({
        id: crypto.randomUUID(),
        by: "Hand-over",
        at: now,
        kind: "Talk",
        text: c.answer,
      });
      c.status = "Working";
    } else {
      check(c.status === "Working");
      job.status = "Done";
      c.status = "Done";
    }
    log(c.status, c);
    return s;
  }
  check(c.status === "Waiting for your yes", "Already answered");
  if (cmd.op === "no") {
    c.status = "You said no";
    c.answered = now;
    log(c.status, c);
    return s;
  }
  check(cmd.op === "yes" || cmd.op === "revise");
  const current = permits(s, c, book, now);
  const warning = safety([c.goal, c.why, c.back, ...c.items.map((x) => x.text)]);
  if (warning) throw new RoomNotice(warning);
  const items = c.items.map((e) => a.entries.find((x) => x.id === e.id));
  check(items.every((e): e is Entry => !!e));
  if (cmd.op === "revise") {
    c.goal = words(cmd.goal, 240);
    const day = (t: number) => local(a.hours ?? s.hours, t).day;
    check(
      !s.cards.some(
        (old) =>
          old.id !== c.id &&
          old.from === a.id &&
          old.to === b.id &&
          old.goal === c.goal &&
          old.status === "You said no" &&
          day(old.answered ?? old.at) === day(now)
      ),
      "This was already asked."
    );
    c.items = structuredClone(items);
    Object.assign(c, current);
    log("Changed the card", c);
    return s;
  }
  check(
    current.version === c.version &&
      current.account === c.account &&
      canonical(items) === canonical(c.items),
    "This changed. Look again."
  );
  check(Array.isArray(cmd.items));
  const selected = cmd.items;
  check(selected.every((id) => c.items.some((e) => e.id === id)));
  c.items = c.items.filter((e) => selected.includes(e.id));
  const active = s.jobs.filter((j) => j.status === "Working");
  check(
    active.length < 4 && active.filter((j) => j.to === b.id).length < 2,
    "Wait for a job to finish."
  );
  c.status = "Working";
  c.answered = now;
  const { id, from, to, asker, agent, goal, account, model, price } = c;
  s.jobs.push({
    id,
    from,
    to,
    asker,
    agent,
    goal,
    account,
    model,
    price,
    at: now,
    status: "Working",
  });
  for (const text of [goal, c.why, c.back, ...c.items.map((x) => x.text)])
    b.entries.push({
      id: crypto.randomUUID(),
      by: "Hand-over",
      at: now,
      kind: "Talk",
      text,
      hop: nextHop(c.items),
    });
  log("You said yes", c);
  s.history.push({ room: b.id, at: now, what: "Received a job for @" + agent, details: id });
  return s;
}
