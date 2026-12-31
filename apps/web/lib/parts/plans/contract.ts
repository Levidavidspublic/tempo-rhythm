export const names = { essential: "Essential", voice: "Plus" };
export type Plan = keyof typeof names;
export type Link = {
  id: string;
  plan: Plan;
  cap: number;
  percent: number;
  expires: string;
  stopped: boolean;
  uses: { person: string; state: string; at: string }[];
};
export type Plans = {
  monthly: Record<Plan, number | null>;
  access: Plan | "free";
  charging: boolean;
  owner: boolean;
  prices: { plan: Plan; cents: number; dated: string; approved: boolean }[];
  links: Link[];
  offer: Pick<Link, "plan" | "percent" | "expires"> | null;
  saved: string[];
  receipts: { txn: string; at: string }[];
  order: null | {
    id: string;
    state: string;
    plan: Plan;
    stopping: boolean;
    ends: string | null;
    renews: string | null;
    sub: string | null;
    txn: string | null;
  };
};
export type Action =
  | { op: "read" | "preview" | "undo" | "stop" | "restart"; code?: string }
  | { op: "make"; plan: Plan; cap: number; percent: number; expires: string }
  | { op: "checkout"; plan: Plan; code?: string }
  | { op: "cancel" | "resume" | "discard"; id: string }
  | { op: "receipt"; txn: string };
export type Result = { view?: Plans; transaction?: string; url?: string };
export type PlanAccess = (userId: string) => Promise<Plans["access"]>;
export const exampleAccess: PlanAccess = async () => "essential";
export const validCode = (code: unknown): code is string =>
  typeof code === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(code);
