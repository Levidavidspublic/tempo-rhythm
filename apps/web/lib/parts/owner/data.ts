import type { Item } from "../../dashboards/data";
import { dayWords } from "../../dashboards/words";

export type Action =
  | { op: "read" }
  | { op: "approve"; email: string }
  | { op: "undo"; email: string; stamp: number };
export type Budget = { spent: number; cap: number };
export type Feedback = {
  kind: "Problem" | "Praise";
  page: string;
  state: "new" | "looking" | "repaired";
  total: number;
};
export type Snapshot = {
  at: number;
  stamp: number | null;
  people: { email: string; at: number }[];
  today: number;
  week: number;
  linkFailures: number;
  ai: number | null;
  timer: number | null;
  reminders: number | null;
  mail: number | null;
  feedback: Feedback[] | null;
  budget: Budget | null;
  versions: Record<"Here" | "Test" | "Live", string | null>;
};
export type Transport = (action: Action) => Promise<Snapshot>;
export const example: Snapshot = {
  at: Date.UTC(2026, 11, 29, 12),
  stamp: null,
  people: [{ email: "river@example.invalid", at: Date.UTC(2026, 11, 28) }],
  today: 8,
  week: 21,
  linkFailures: 0,
  ai: null,
  timer: null,
  reminders: null,
  mail: null,
  feedback: [{ kind: "Problem", page: "plan", state: "looking", total: 2 }],
  budget: { spent: 1.25, cap: 5 },
  versions: { Here: "a9928031", Test: "a9928031", Live: null },
};
export const tempo: Transport = async (action) => {
  const response = await fetch("/api/owner", {
    method: "POST",
    headers: { "x-tempo-session": "1", "content-type": "application/json" },
    body: JSON.stringify(action),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
};

export function moment(at: number, now: number) {
  const d = new Date(at);
  return (
    dayWords(d.toISOString().slice(0, 10), new Date(now).toISOString().slice(0, 10)) +
    " · " +
    d.toISOString().slice(11, 16) +
    " UTC"
  );
}
export type Line = Required<Pick<Item, "text" | "detail">> & { when?: string };
export type Sheet = { name: string; note: string; head: string[]; rows: Line[]; empty?: string };
export function sheets(s: Snapshot): Sheet[] {
  const row = (text: string, detail: string | number, when?: string) => ({
    text,
    detail: String(detail),
    when,
  });
  const signal = (name: string, at: number | null, proof: string) =>
    row(name, at ? proof : "No check yet", at ? moment(at, s.at) : "—");
  const usd = (v: number) => "$" + v.toFixed(4).replace(/(\.\d\d)00$/, "$1");
  return [
    {
      name: "Requests",
      note: "Let someone in after they verify their email.",
      head: ["Email", "Asked"],
      empty: "No one is waiting.",
      rows: s.people.map((p) => row(p.email, moment(p.at, s.at))),
    },
    {
      name: "Activity",
      note: "People who changed tasks or study items, saved a chat message, saved a timer or started a job. Weeks start Monday, UTC.",
      head: ["Time", "People"],
      rows: [row("Today", s.today), row("This week", s.week)],
    },
    {
      name: "Health",
      note: "Site and database are checked now. Other times show the last recorded event, not a live test.",
      head: ["Service", "Last result", "When"],
      rows: [
        signal("Site", s.at, "Answered"),
        signal("Database", s.at, "Answered"),
        signal("Sign-in mail", s.mail, "Email verified"),
        signal("AI", s.ai, "Call recorded"),
        signal("Reminders", s.reminders, "Sent"),
        signal("Timer", s.timer, "Time saved"),
      ],
    },
    {
      name: "Failures",
      note: "Link failures since midnight UTC. Chat failures are not measured.",
      head: ["What failed", "Times today"],
      rows: [row("Chat", "Not measured"), row("Opening links", s.linkFailures)],
    },
    {
      name: "Feedback",
      note: (s.feedback ? s.feedback.reduce((n, f) => n + (f.state === "new" ? f.total : 0), 0) + " waiting in Tell us. " : "") +
        "Tester reports by page and state. Private text stays out.",
      head: ["Report", "State", "Count"],
      rows: (s.feedback ?? []).map((f) =>
        row(
          f.kind + " · " + f.page,
          { new: "New", looking: "Checking", repaired: "Fixed" }[f.state],
          String(f.total)
        )
      ),
      empty: s.feedback ? "No reports yet." : "Feedback is not connected.",
    },
    {
      name: "AI budget",
      note: "Built-in AI today, in US dollars. Resets at midnight UTC.",
      head: ["Today", "USD"],
      rows: s.budget
        ? [
            row("Spent", usd(s.budget.spent)),
            row("Left", usd(Math.max(0, s.budget.cap - s.budget.spent))),
            row("Daily limit", usd(s.budget.cap)),
          ]
        : [],
      empty: "Budget is unavailable.",
    },
    {
      name: "Versions",
      note: "Builds reported by the deployment settings.",
      head: ["Where", "Revision"],
      rows: Object.entries(s.versions).map(([name, value]) => row(name, value ?? "Not reported")),
    },
  ];
}
export function filterRows(rows: Line[], filter: string) {
  const key = filter.trim().toLowerCase();
  return rows.filter((r) => [r.text, r.detail, r.when].some((v) => v?.toLowerCase().includes(key)));
}
export function csv(head: string[], rows: Line[]) {
  const quote = (v: string) =>
    '"' + (/^[\s\uFEFF]*[=+@-]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
  return [head, ...rows.map((r) => [r.text, r.detail, r.when ?? ""].slice(0, head.length))]
    .map((values) => values.map(quote).join(","))
    .join("\r\n");
}
