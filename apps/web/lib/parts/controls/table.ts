import { fail } from "../../insforge/flow/contract";
import source from "./settings.json";

export const levels = { simple: "Simple", standard: "Standard", advanced: "Advanced" };
export type Level = keyof typeof levels;
export type Values = Record<string, string>;
export type Saved = { version: number; values: Values };
export type Row = {
  id: string;
  contract: string;
  feature: string;
  group: string;
  name: string;
  explain: string;
  kind: "switch" | "choice" | "account" | "slider" | "time" | "text" | "fixed";
  choices: string[] | string;
  standard: number | string;
  kept: "person" | "device" | "room";
  plan: "free" | "20" | "50";
  shown: Level;
  who: string;
  needs: string;
  exists: "yes" | "partly" | "no";
  parent?: string;
  reason?: string;
  file: string;
  availability: "edit" | "open" | "fixed" | "not shown";
};
export const routes: Values = {
  "ME-NAME": "/settings/profile",
  "ME-WEEK": "/settings/preferences",
  "ME-ZONE": "/settings/preferences",
  "LOOK-THEME": "/settings/preferences",
  "LOOK-MOTION": "/settings/preferences",
  "LOOK-SIZE": "/settings/preferences",
  "LOOK-FONT": "/settings/preferences",
  "READ-AUTO": "/coach",
  "REM-ALL": "/notifications",
  "REM-MAX": "/notifications",
  "REM-MORNING": "/notifications",
  "REM-EVENING": "/notifications",
  "REM-QUIETFROM": "/notifications",
  "REM-QUIETTO": "/notifications",
  "REM-PAUSE": "/notifications",
  "REM-OWN": "/settings/nags",
  "PRIV-MEMORY": "/settings/memory",
  "AI-KEY-ADD": "/settings/ai-keys",
  "AI-KEY-MANY": "/settings/ai-keys",
  "DATA-DELETE": "/settings/privacy",
  "LOOK-DASHCOL": "/insights",
  "AGENT-NEWS": "/agents",
  "AI-FIRST-ON": "/notifications",
};
export const callers = {
  "harness/coach": "JOBS",
  "server/ops/rooms": "ROOM",
  "server/ops/chat": "COACH",
  "server/coach-status": "COACH",
  "server/ops/flow/coach": "SMALL",
  "server/ops/flow/today": "PLAN",
  "server/ops/flow/self": "PLAN",
  "server/ops/flow/guide": "SCREEN",
  "server/ops/flow/pages": "WRITE",
  "server/ops/flow/capture": "DUMP",
  "server/ops/parts/agent-box": "COACH",
  "server/ops/parts/hobby": "COACH",
} as const;
export type AI = (typeof callers)[keyof typeof callers] | "ALL";
export const ai: AI[] = [
  "ALL",
  ...new Set(Object.values(callers).filter((code) => code !== "ROOM")),
];
export const inherit = "same as for all AI";
const editable = new Set([
  "ON",
  "PROVIDER",
  "ACCOUNT",
  "MODEL",
  "THINK",
  "DAY",
  "MONTH",
  "WARN",
  "LENGTH",
  "TONE",
  "VOICE",
  "SPEED",
  "LANG",
  "ALONE",
  "READ",
  "KEEP",
]);
function availability(row: (typeof source)[number]): Row["availability"] {
  if (row.kind === "fixed") return "fixed";
  if (routes[row.id]) return "open";
  if (row.id === "MODE-LEVEL") return "edit";
  const [prefix, code, key] = row.id.split("-");
  if (prefix === "AI" && ai.includes(code as AI) && editable.has(key) && row.kept === "person")
    return "edit";
  return "not shown";
}
// Keep the owner's catalog intact, including unavailable rows and source evidence.
export const table: Row[] = source.map(
  (raw) => ({ ...raw, availability: availability(raw) }) as Row
);
const index = new Map(table.map((row) => [row.id, row]));
export const rowFor = (id: string) => index.get(id) ?? fail("validation");
export const actions = ["only answers", "suggests, I say yes"];
export function choices(row: Row): string[] {
  if (row.id.endsWith("-ALONE")) return row.id === "AI-SCREEN-ALONE" ? ["only answers"] : actions;
  if (Array.isArray(row.choices)) return row.choices;
  if (row.id.endsWith("-TONE") || row.id.endsWith("-SPEED")) {
    const speed = row.id.endsWith("-SPEED");
    return [
      ...(row.parent ? [inherit] : []),
      ...Array.from({ length: speed ? 16 : 11 }, (_, n) => String(speed ? (n + 5) / 10 : n)),
    ];
  }
  return [];
}
// Both the range and the proposed standard come from the supplied catalog.
function ceiling(row: Row) {
  const match = typeof row.choices === "string" && /0 to (\d+) dollars/.exec(row.choices);
  if (!match) return fail("validation");
  return Number(match[1]);
}
export function normalize(input: unknown): Values {
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail("validation");
  const result: Values = {};
  for (const [id, value] of Object.entries(input)) {
    const row = rowFor(id);
    if (row.availability !== "edit" || typeof value !== "string") return fail("validation");
    if (value === String(row.standard)) continue;
    let clean = value;
    if (/-(DAY|MONTH)$/.test(id)) {
      if (!/^(0|[1-9]\d{0,2})(\.\d{1,2})?$/.test(value) || Number(value) > ceiling(row))
        return fail("validation");
      clean = Number(value).toFixed(2);
    } else if (id.endsWith("-READ")) {
      const items = value.split("|");
      const allowed = choices(row);
      if (
        items.some((item) => !allowed.includes(item)) ||
        (items.length > 1 && items.includes(allowed[0]))
      )
        return fail("validation");
      clean = allowed.filter((item) => items.includes(item)).join("|");
    } else if (!choices(row).includes(value)) return fail("validation");
    result[id] = clean;
  }
  return result;
}
export function resolve(values: Values, row: Row): string {
  const own = values[row.id] ?? String(row.standard);
  if (row.parent && (own === inherit || own.startsWith("no own limit")))
    return resolve(values, rowFor(row.parent));
  return own;
}
// The catalog describes defaults in prose. The editor and server share
// these exact checkbox values, including the exclusive first option.
const standardRead: Record<AI, string> = {
  ALL: "tasks|calendar|pages|memory",
  COACH: "tasks|calendar|pages|memory",
  PLAN: "tasks|calendar|habits and goals",
  DUMP: "tasks",
  SMALL: "tasks",
  WRITE: "",
  SCREEN: "",
  JOBS: "",
  ROOM: "",
};
export function readSelection(row: Row, value: string) {
  if (value !== String(row.standard)) return value.split("|");
  const items = standardRead[row.id.split("-")[1] as AI];
  return items ? items.split("|") : [choices(row)[0]];
}
export function settings(values: Values, feature: AI): Values {
  const p: Values = {};
  for (const key of editable) p[key] = resolve(values, rowFor("AI-" + feature + "-" + key));
  if (values["AI-ALL-ON"] !== "on" || p.ON !== "on") p.ON = "off";
  const all = readSelection(rowFor("AI-ALL-READ"), resolve(values, rowFor("AI-ALL-READ")));
  const own = readSelection(rowFor("AI-" + feature + "-READ"), p.READ);
  p.READ = own.filter((item) => all.includes(item)).join("|") || "only what I write now";
  // A feature may narrow global permission, never grant itself more.
  if (values["AI-ALL-ALONE"] === actions[0] || feature === "SCREEN") p.ALONE = actions[0];
  if (values["AI-ALL-KEEP"] === "nothing") p.KEEP = "nothing";
  if (values["AI-ALL-KEEP"] === "only this talk" && p.KEEP !== "nothing") p.KEEP = "only this talk";
  if (p.KEEP === "the standard below") p.KEEP = String(rowFor("AI-" + feature + "-KEEP").standard);
  return p;
}
export function visible(level: Level, query: string, changed: boolean, values: Values) {
  const q = query.trim().toLowerCase();
  const modes = Object.keys(levels);
  return table.filter(
    (row) =>
      row.availability !== "not shown" &&
      (changed ? row.id in values : modes.indexOf(row.shown) <= modes.indexOf(level)) &&
      (!q ||
        [row.feature, row.group, row.name, row.explain, row.id].join(" ").toLowerCase().includes(q))
  );
}

// The plans part supplies entitlements. Only the owner can set these amounts.
// A missing allowance must never be treated as an unlimited balance.
export const includedMonthlyCents: Record<"20" | "50", number | null> = {
  "20": null,
  "50": null,
};
export type Funding = "tempo" | "key" | "inbox" | "chatgpt";
export type Access = {
  plan: Row["plan"];
  connection: Funding | null;
  remainingCents: number;
};
export function payer(feature: AI, way: Funding, access: Access): string | null {
  const agent = feature === "JOBS" || feature === "ROOM";
  if (agent && (access.plan !== "50" || way === "tempo")) return null;
  if (way === "tempo") {
    if (access.plan === "free" || !includedMonthlyCents[access.plan] || access.remainingCents <= 0)
      return null;
    return "Included in Tempo";
  }
  if (access.connection !== way) return null;
  if (way === "key") return "You pay the company by use";
  if (way === "inbox") return "Your connected agent";
  // A connected ChatGPT plan is independent of the person's Tempo subscription.
  return "Your ChatGPT plan";
}
