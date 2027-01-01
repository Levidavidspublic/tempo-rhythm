export type Plan = 0 | 20 | 50;
export const minimum = {
  stop: 0,
  history: 0,
  read: 0,
  crisisHelp: 0,
  export: 0,
  deletion: 0,
  ownWords: 0,
  chatGPTPlan: 0,
  includedAI: 20,
  moreIncludedAI: 50,
  coach: 20,
  planning: 20,
  memory: 20,
  tasks: 20,
  pages: 20,
  calendar: 20,
  habits: 20,
  guide: 20,
  pushToTalk: 20,
  ownKey: 20,
  rooms: 50,
  agents: 50,
  agentToAgent: 50,
  severalAccounts: 50,
  liveVoice: 50,
} as const satisfies Record<string, Plan>;

export function allows(plan: unknown, feature: keyof typeof minimum) {
  const valid = plan === 50 || plan === 20 ? plan : 0;
  return valid >= minimum[feature];
}

export interface Plans {
  voucher(person: string): Promise<Plan>;
}
export const examplePlans: Plans = {
  async voucher(person) {
    return person === "example" ? 50 : 0;
  },
};

/** n-ways supplies eligibility. No credentials or plan sign-ins cross this boundary. */
export interface Ways {
  acceptsOwnKey(company: string): boolean;
}
export const exampleWays: Ways = {
  acceptsOwnKey: (company) => company === "openai" || company === "anthropic",
};
export type Payer = "included" | "plan" | "metered";
export const payment = {
  included: "Included in Tempo",
  plan: "Your plan",
  metered: "You pay the company by use",
} as const satisfies Record<Payer, string>;
export type Allowances = { included20: number | null; included50: number | null };
export function entitlement(plan: Plan, settings: Allowances) {
  return {
    included: allows(plan, "includedAI"),
    monthly: plan === 50 ? settings.included50 : plan === 20 ? settings.included20 : 0,
    agents: allows(plan, "agents") ? "connected only" : "off",
    chatGPTPlan: allows(plan, "chatGPTPlan"),
  } as const;
}

export type Limits = { job: number; daily: number; monthly: number };
export type Profile = {
  id: string;
  name: string;
  word: string;
  colour: "Indigo" | "Pine" | "Clay";
  daily: number;
  monthly: number;
  paused: boolean;
  empty: "stop" | "ask" | "next";
  fallback: string;
};
export type Account = Profile & {
  provider: string;
  hint: string;
  version: number;
  tested: boolean;
  today: number;
  month: number;
  last: string | null;
};
export type Room = Limits & {
  id: string;
  title: string;
  account: string;
  today: number;
  month: number;
  agents: { id: string; name: string; account: string }[];
};
export type Job = {
  id: string;
  room: string;
  account: string;
  state: string;
  unknown: boolean;
  reason: string | null;
  model: string | null;
  maximum: number | null;
};
export type Line = {
  payer: "metered";
  id: string;
  account: string;
  model: string;
  job: string;
  cost: number | null;
  state: string;
};
export type Book = {
  plan: Plan;
  allowances: Allowances;
  revision: string;
  zone: string;
  defaults: Limits;
  accounts: Account[];
  keys: Pick<Account, "id" | "provider" | "hint" | "version">[];
  rooms: Room[];
  jobs: Job[];
  history: Line[];
};
export type Change =
  | { op: "fallback"; id: string; account: string; version: number }
  | { op: "save"; profile: Profile; version: number; closed?: string }
  | { op: "move" | "remove" | "wait" | "finish" | "approve"; id: string }
  | {
      op: "bind";
      room: string;
      agent: string;
      account: string;
      running: "keep" | "stop";
      limits: Limits;
    };

export function money(cents: number | null) {
  return cents === null ? "Cost unknown" : "$" + (cents / 100).toFixed(2);
}
export function state(row: Account): "Check key" | "Paused" | "Day limit reached" | "Month limit reached" | "Ready" {
  if (!row.tested) return "Check key";
  if (row.paused) return "Paused";
  if (row.today >= row.daily) return "Day limit reached";
  if (row.month >= row.monthly) return "Month limit reached";
  return "Ready";
}
export function label(row: Account) {
  return [row.provider, row.name, "…" + row.hint, state(row)].join(" · ");
}
export function offer(job: Job, rows: Account[]) {
  const from = rows.find((k) => k.id === job.account);
  if (job.state !== "limit" || !job.reason?.startsWith("Account") || from?.empty !== "next") return;
  return rows.find(
    (k) => k.id === from.fallback && k.provider !== from.provider && state(k) === "Ready"
  );
}
export function fallback(row: Account, rows: Account[]) {
  if (row.empty === "stop") return "Stop here.";
  const next = rows.find(
    (a) => a.id === row.fallback && a.provider !== row.provider && state(a) === "Ready"
  );
  return row.empty === "next" && next
    ? "Ask before using " + label(next) + ". Cost unknown."
    : "Stop and ask me.";
}
export function validLimits(l: Limits) {
  return (
    !!l &&
    [l.job, l.daily, l.monthly].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000)
  );
}
export function valid(p: Profile) {
  return (
    !!p &&
    typeof p.name === "string" &&
    !!p.name.trim() &&
    p.name.length <= 80 &&
    typeof p.word === "string" &&
    !!p.word.trim() &&
    p.word.length <= 32 &&
    typeof p.id === "string" &&
    typeof p.fallback === "string" &&
    ["Indigo", "Pine", "Clay"].includes(p.colour) &&
    typeof p.paused === "boolean" &&
    ["stop", "ask", "next"].includes(p.empty) &&
    validLimits({ ...p, job: 0 })
  );
}
export function profile(a: Profile): Profile {
  const { id, name, word, colour, daily, monthly, paused, empty, fallback } = a;
  return {
    id,
    name: name.trim(),
    word: word.trim(),
    colour,
    daily,
    monthly,
    paused,
    empty,
    fallback: empty === "next" ? fallback : "",
  };
}
