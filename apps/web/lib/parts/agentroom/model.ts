// One card for each agent, made only from what Tempo has saved. Where nothing is saved, the card says so.
import { emergencyAnswer } from "../../ai/crisis";
import { MEDICINE_LINES } from "../../ai/dose";
import { LINES } from "../../ai/dose-lines";
import type { AgentNow } from "../../updates/types";
import { states } from "../ways/contract";

export type Source = "tempo" | "links" | "crew" | "tools";
/** Tempo's own helper, an agent the person connected, or something outside that Tempo calls. */
export type Kind = "own" | "joined" | "called";
export type Door = { to: "jobs" | "room" | "tasks"; id: string } | { to: "connect" } | { to: "controls" } | { to: "integrations" };
export type Card = {
  key: string;
  source: Source;
  kind: Kind;
  name: string;
  /** Tells two agents with one name apart. */
  place: string | null;
  link: "builtin" | "connected" | "never" | "ended" | "broken" | "unknown";
  seen: number | null;
  state: "working" | "asks" | "given" | "resting" | "unknown";
  doing: string | null;
  since: number | null;
  result: { text: string; at: number | null; door: Door } | null;
  /** False: there may be an older result that this page cannot see. */
  resultKnown: boolean;
  waits: number;
  ask: Door | null;
  door: Door;
  note: string | null;
};
export type View = {
  /** The account that was read, so that a screen of someone else on this device never shows it. */
  owner: string;
  at: number;
  self: boolean;
  cards: Card[];
  missing: Source[];
  more: boolean;
};
type Row = Record<string, unknown>;

export const kindWords: Record<Kind, string> = {
  own: "Tempo’s own helper",
  joined: "An agent you connected",
  called: "Outside, called by Tempo",
};
export const sourceWords: Record<Source, string> = {
  tempo: "Tempo’s jobs and rooms",
  links: "the agents you connected",
  crew: "the agents that work together",
  tools: "the outside tools",
};

const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((row) => row && typeof row === "object") : [];
const text = (value: unknown) => (typeof value === "string" && value.trim() ? veil(value) : null);
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
/** A saved moment, in milliseconds. */
function moment(value: unknown) {
  if (typeof value !== "string") return number(value);
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}
const latest = (...values: (number | null)[]) =>
  values.reduce((a, b) => (a === null || (b !== null && b > a) ? b : a), null);

/** Tempo's fixed words about help and medicine. They stay whole, whoever sends them. */
export const fixedWords = (words: string) =>
  emergencyAnswer(words) || words === MEDICINE_LINES || words.endsWith(`\n${MEDICINE_LINES}`);

const hidden = "[hidden]";
/** An address with or without its beginning: the host, and then the path. */
const address = /(\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s/?#"'<>]+|(?<![\w.@/-])(?:[a-z\d-]+\.)+[a-z]{2,}(?::\d+)?)(\/[^\s?#"'<>]*)/gi;
/** Behind these, the next parts of a path are often the key itself. */
const keyPlace = /hook|token|secret|passw|api-?key|^keys?$|^auth$|^(?:reset|invite|magic)/i;
const hasVowel = /[aeiouy]/i;
/** "getting-started", "Overview", "v2", "שלום": words with their separators, no other digits. */
const plain = (part: string) => part.split(/[^\p{L}\p{M}\d]+/u).every((word) =>
  !word || /^v\d{1,2}$/i.test(word) || (!/\d/.test(word) && word.length <= 20 && (!/^[a-z]+$/i.test(word) || (/^(?:[A-Z]?[a-z]+|[A-Z]+)$/.test(word) && (word.length < 5 || hasVowel.test(word))))));
/** Letters and digits that change places all the time, or one long run that is no word. */
function keyLike(part: string) {
  if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(part)) return false;
  const pieces = part.match(/[a-z\d]+/gi) ?? [];
  if (pieces.some((piece) => /^[a-z]+$/i.test(piece) && (piece.length >= 32 || (piece.length >= 9 && !hasVowel.test(piece))))) return true;
  const length = pieces.join("").length;
  const runs = pieces.flatMap((piece) => piece.match(/[A-Z]?[a-z]+|[A-Z]+|\d+/g) ?? []).length;
  return length >= 12 && runs - pieces.length >= 5 && length / runs <= (length >= 20 ? 3.5 : 2.5);
}
function veilPath(host: string, path: string) {
  let follows = /(?:^|[/@.])(?:web)?hooks?\./i.test(host);
  return path.split("/").map((raw) => {
    const end = /[).,;:!\]}]*$/.exec(raw)?.[0] ?? "";
    const part = raw.slice(0, raw.length - end.length);
    let read = part;
    try {
      read = decodeURIComponent(part);
    } catch {
      // A broken % is read as it stands.
    }
    const key = keyLike(read) || (follows && !plain(read));
    follows ||= keyPlace.test(read);
    return part && key ? hidden + end : raw;
  }).join("/");
}

const helpEnds = [`\n${MEDICINE_LINES}`, ...LINES.emergency.map((line) => `\n${line}`)];
/** What an agent writes can hold a key. It never reaches the screen. Tempo's own help at the end stays word for word. */
export function veil(words: string): string {
  if (emergencyAnswer(words) || words === MEDICINE_LINES) return words;
  const help = helpEnds.find((end) => words.endsWith(end));
  if (help) return veil(words.slice(0, -help.length)) + help;
  return words
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, hidden)
    // The words in front of the @ of an address, and everything after its ? or #.
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, `$1${hidden}@`)
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^\s?#]+)[?#][^\s)\]>"']+/gi, `$1?${hidden}`)
    .replace(address, (_, host: string, path: string) => host + veilPath(host, path))
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, `$1 ${hidden}`)
    .replace(/\b((?:[\w-]*[_-])?(?:api[_-]?key|token|secret|password|passwd|authorization))(["']?\s*[:=]\s*)(?!\[hidden\]|(?:bearer|basic)\s)("[^"]*"|'[^']*'|[^\s,;]+)/gi, `$1$2${hidden}`)
    // Known beginnings, signed tokens, and long runs of mixed letters and digits.
    .replace(/\b(?:tmcp_|sk[-_]|pk_|rk_|gh[a-z]_|github_pat_|xox[a-z]-|AKIA|AIza|glpat-)[\w-]{8,}/g, hidden)
    .replace(/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g, hidden)
    .replace(/(?<![\w-])(?![\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}(?![\w-]))(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}(?![\w-])/g, hidden);
}

const blank = {
  place: null, seen: null, doing: null, since: null, result: null, resultKnown: true, waits: 0, ask: null, note: null,
} satisfies Partial<Card>;

/** Background jobs share one card for each helper. Every room agent has its own. */
export function tempoCards(agents: AgentNow[], rooms: unknown): Card[] {
  const cards = new Map<string, Card>();
  const places = new Map(rows(rooms).map((row) => [`${row.room}:${row.handle}`, row]));
  const listed = new Set<string>();
  for (const { who, state, doing, startedAt, since, last } of agents) {
    const room = who.kind === "room";
    const door: Door = { to: who.kind === "job" ? "jobs" : "room", id: who.id };
    const place = room ? places.get(`${who.id}:${who.handle}`) : undefined;
    // The same person can come from two rooms. A room agent belongs to its room.
    const key = room ? `room:${who.id}:${who.handle}` : `job:${who.handle ?? ""}:${who.name}`;
    listed.add(key);
    let card = cards.get(key);
    if (!card) {
      const outside = place?.outside === true;
      const seen = number(place?.seen);
      card = {
        ...blank, key, source: "tempo", kind: outside ? "called" : "own", name: veil(who.name),
        // For a room Tempo saves the room's title, not what is done in it.
        place: room ? text(doing) : "Background jobs",
        link: room && !place ? "unknown" : !outside ? "builtin" : seen ? "connected" : "never",
        seen: outside ? seen : null, state: "resting", door,
      };
      cards.set(key, card);
    }
    if (state === "needs_yes") {
      card.waits++;
      card.ask ??= door;
    }
    // Working says more than waiting, and waiting more than resting. The server sends the newest first.
    const rank = { working: 2, needs_yes: 1, resting: 0 };
    const now = { working: 2, asks: 1, given: 0, resting: 0, unknown: 0 };
    // A word this page does not know is not a rest.
    if (!Object.hasOwn(rank, state)) {
      if (card.state === "resting") card.state = "unknown";
    } else if (rank[state] > now[card.state] || (card.state === "resting" && state === "resting" && card.since === null)) {
      card.state = state === "needs_yes" ? "asks" : state;
      card.doing = room || state === "resting" ? null : text(doing);
      card.since = state === "working" ? startedAt : since;
      card.door = door;
    }
    if (last?.kind === "done" && (!card.result || last.at > (card.result.at ?? 0)))
      card.result = { text: veil(last.body), at: last.at, door };
    // A newer start hides the end before it, and old work has no update at all. Then an older result can exist.
    if (last ? last.kind !== "done" : !room || !place || !!place.seen) card.resultKnown = false;
  }
  return [...cards.values()];
}

/** What the wake-up of an agent came to, in the words of Bring your AI. */
const called = (status: unknown) =>
  typeof status === "string" && Object.hasOwn(states, status) ? states[status as keyof typeof states] : null;

const letterState = new Map<unknown, Card["state"]>([["asks", "asks"], ["working", "working"], ["taken", "working"], ["send", "given"]]);
/** Agents the person gave access to with a token (the Connect an agent page). */
export function linkCards(links: unknown, now: number, wake?: { link?: unknown; status?: unknown }): Card[] {
  return rows(links).map((link) => {
    const id = String(link.id);
    const door: Door = { to: "connect" };
    const letters = rows(link.letters);
    const expires = moment(link.expires);
    const ended = link.stopped === true || (expires !== null && expires <= now);
    const seen = latest(moment(link.seen), moment(link.polled));
    const card: Card = {
      ...blank, key: `link:${id}`, source: "links", kind: "joined",
      name: link.program === "Another one" ? "Another agent" : (text(link.program) ?? "Another agent"),
      place: `Access ${id.slice(0, 8)}`,
      link: ended ? "ended" : expires === null ? "unknown" : seen ? "connected" : "never", seen, state: "resting", door,
      resultKnown: !link.nextLetter,
      note: link.stopped === true ? "You stopped its access."
        : ended ? "Its access has run out."
          : wake?.link === link.id ? called(wake?.status) : null,
    };
    // The newest line of each job says where that job stands.
    const jobs = new Map<unknown, Row>();
    for (const letter of letters) if (letter.job && !jobs.has(letter.job)) jobs.set(letter.job, letter);
    const open = [...jobs.values()].filter(({ kind }) => kind !== "done");
    const asking = open.filter(({ kind }) => kind === "asks");
    const current = open.find(({ kind }) => kind === "working" || kind === "taken") ?? asking[0] ?? open[0];
    if (current && !ended) {
      const own = letters.filter(({ job }) => job === current.job);
      // After the person's answer nothing says whether the agent went on.
      card.state = letterState.get(current.kind) ?? "unknown";
      card.doing = text(current.kind === "working" || current.kind === "asks" ? current.words : own.find(({ kind }) => kind === "send")?.words);
      const from = card.state === "working" ? own.findLast(({ kind }) => kind === "taken" || kind === "working") : current;
      // Without the line that began it, only the newest one is certain. Then no start is named.
      card.since = card.state === "working" && from?.kind !== "taken" ? null : moment(from?.sent);
    } else if (!current && link.nextLetter) card.state = "unknown";
    if (!ended && asking.length) {
      card.waits = asking.length;
      card.ask = door;
    }
    const done = letters.find(({ kind, words }) => kind === "done" && text(words));
    if (done) card.result = { text: text(done.words) as string, at: moment(done.sent), door };
    return card;
  });
}

const OPEN = new Set(["review", "working", "waiting", "return"]);
const OVER = new Set(["completed", "failed", "canceled"]);
/** The agents of Work together: some live outside, some are Tempo's own. */
export function crewCards(board: Row): Card[] {
  const door: Door = { to: "controls" };
  const events = rows(board.events);
  const tasks = rows(board.tasks);
  const agents = rows(board.agents);
  // SQL sends at most 100 jobs, the open ones first, and says how many are open in all.
  const allOpen = typeof board.open === "number"
    ? tasks.filter(({ state }) => OPEN.has(String(state))).length >= board.open : tasks.length < 100;
  const heard = (test: (event: Row) => boolean) => moment(events.find(test)?.at);
  if (tasks.some((task) => (task.brief as Row)?.morning)) agents.push({ id: null, kind: "jobs", name: "Morning catch-up" });
  return agents.map((agent) => {
    const outside = agent.kind === "outside";
    const mine = tasks.filter((task) =>
      agent.id === null ? (task.brief as Row)?.morning : task.worker === agent.id && !(task.brief as Row)?.morning);
    const open = mine.filter(({ state }) => OPEN.has(String(state)));
    const asking = open.filter(({ state }) => state === "review" || state === "return");
    const current = open.find(({ state }) => state === "working") ?? asking[0] ?? open[0];
    const seen = outside ? heard(({ actor }) => actor === agent.id) : null;
    const newest = (a: Row, b: Row) => (moment(b.created) ?? 0) - (moment(a.created) ?? 0);
    const answered = mine.filter(({ answer }) => text(answer)).sort(newest)[0];
    const action = current?.state === "working" ? "approve" : current?.state === "return" ? "finish" : null;
    return {
      ...blank, key: `crew:${agent.id ?? "morning"}`, source: "crew", kind: outside ? "joined" : "own",
      name: text(agent.name) ?? "Agent", place: "Work together",
      // It has access. Without a word from it, nothing says whether anyone uses that access.
      link: !outside ? "builtin" : seen ? "connected" : "unknown", seen,
      state: !current ? (allOpen && mine.every(({ state }) => OVER.has(String(state))) ? "resting" : "unknown") : current.state === "working" ? "working" : asking.includes(current) ? "asks" : "given",
      doing: current ? text((current.brief as Row)?.goal) : null,
      since: !current ? null : action === null ? moment(current.created)
        : heard((event) => event.task === current.id && event.action === action),
      result: answered ? {
        text: text(answered.answer) as string, door,
        at: heard(({ task, action: did }) => task === answered.id && did === "finish"),
      } : null,
      resultKnown: tasks.length < 100, waits: asking.length, ask: asking.length ? door : null, door,
      note: current?.state === "waiting" ? "It waits for the answer of another agent." : null,
    };
  });
}

const words = (value: string) => value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
const toolLink: Record<string, Card["link"]> = {
  connected: "connected", needs_reauth: "broken", unavailable: "unknown", pending_confirm: "never", revoking: "ended", disconnected: "ended",
};
const CALLS = new Set<unknown>(["running", "needs you", "waiting", "done", "declined"]);
/** Tools and agents behind Executor that Tempo calls for a task. */
export function toolCards(tools: { path: string }[], calls: unknown, connection: unknown): Card[] {
  const link = connection && typeof connection === "object" ? (connection as Row) : null;
  const status = link?.status;
  const all = rows(calls);
  const paths = [...new Set([...tools.map(({ path }) => path), ...all.map(({ path }) => String(path))])];
  return paths.map((path) => {
    const [, app = "", ...parts] = path.split(".");
    const name = words(app);
    const mine = all.filter((call) => call.path === path);
    const find = (state: string) => mine.find((call) => call.state === state);
    const to = (call: Row): Door => ({ to: "tasks", id: String(call.task) });
    const running = find("running"), asks = find("needs you"), queued = find("waiting"), lost = mine.find((call) => !CALLS.has(call.state)), done = find("done");
    const current = running ?? asks ?? queued;
    const over = latest(number(done?.at), number(find("declined")?.at)) ?? 0;
    const unsure = !current && lost && (number(lost.at) ?? 0) > over;
    return {
      ...blank, key: `tool:${path}`, source: "tools", kind: "called",
      name: name.charAt(0).toUpperCase() + name.slice(1), place: words(parts.join(" ")) || null,
      link: !link ? "never" : typeof status === "string" && Object.hasOwn(toolLink, status) ? toolLink[status] : "unknown",
      seen: number(done?.at),
      state: running ? "working" : asks ? "asks" : queued ? "given" : unsure ? "unknown" : "resting",
      doing: current ? text(current.title) : null,
      since: current ? number(current.at) : null,
      result: done ? { text: text(done.result) ?? "Finished, without words.", at: number(done.at), door: to(done) } : null,
      waits: number(asks?.total) ?? 0, ask: asks ? to(asks) : null,
      door: status === "connected" && mine.length ? to(current ?? mine[0]) : { to: "integrations" },
      note: !tools.some((tool) => tool.path === path) ? "Tempo no longer calls this tool."
        : unsure ? "Its last call has no confirmed end. Check Executor before trying again." : null,
    };
  });
}

/** The only card an agent account gets. Tempo saves when it came, not what it does. */
export function selfCard(self: unknown): Card {
  return {
    ...blank, key: "self", source: "tempo", kind: "joined", name: "This agent account", link: "connected",
    seen: number((self as Row | null)?.seen), state: "unknown", resultKnown: false, door: { to: "jobs", id: "" },
  };
}

const urgency = (card: Card) => (card.waits ? 0 : card.state === "working" ? 1 : card.link === "ended" ? 3 : 2);
/** What needs the person first. Only used when the list is opened, or when the person asks for it. */
export const sorted = <T extends Card>(cards: readonly T[]) => [...cards].sort((a, b) => urgency(a) - urgency(b));

/** `at`: from when this card is. `gone`: the newest list no longer has it. */
export type Shown = Card & { at: number; gone?: boolean };
/** New facts in the old places. Nothing moves up or down, and new agents come at the end. */
export function settle(shown: readonly Shown[], view: View): Shown[] {
  const fresh = new Map(view.cards.map((card) => [card.key, card]));
  const kept = shown.map((old): Shown => {
    const card = fresh.get(old.key);
    fresh.delete(old.key);
    if (card) return { ...card, at: view.at };
    // Not read this time is not the same as gone: it keeps its own time.
    return view.missing.includes(old.source) ? old : { ...old, gone: true };
  });
  return [...kept, ...sorted([...fresh.values()]).map((card) => ({ ...card, at: view.at }))];
}
