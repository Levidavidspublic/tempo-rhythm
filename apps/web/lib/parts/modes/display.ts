import { screens, type Screen } from "../../../components/flow/routes";

export const modes = ["simple", "standard", "advanced"] as const;
export type Mode = (typeof modes)[number];
export const readMode = (value: unknown): Mode =>
  modes.find((mode) => mode === value) ?? "standard";

type Focus = "access" | "step" | "write" | "list" | "conversation" | "practice" | "settings";
const show = (simple: Focus) => ({ simple, standard: "workspace", advanced: "tools" } as const);

// Account entry stays outside the signed-in workspace. Editors keep their entire document.
const views = {
  workshop: show("write"), tutor: show("conversation"), beside: show("practice"),
  signIn: show("access"), signUp: show("access"), verify: show("access"), onboarding: show("access"),
  today: show("step"), dump: show("write"), daily: show("write"), weekly: show("write"),
  plan: show("list"), calendar: show("list"), tasks: show("list"), priority: show("list"),
  energy: show("list"), checklists: show("list"), projects: show("list"), project: show("list"),
  board: show("list"), notes: show("list"), newPage: show("write"), page: show("write"),
  journal: show("write"), templates: show("list"), builder: show("write"), sketch: show("write"),
  editor: show("write"), run: show("practice"), habits: show("list"), habit: show("practice"),
  routines: show("list"), routine: show("practice"), goals: show("list"), goal: show("write"),
  progress: show("list"), tracking: show("practice"), movement: show("practice"),
  breathwork: show("practice"), insights: show("list"), activity: show("list"),
  coach: show("conversation"), chat: show("conversation"), jobs: show("list"),
  rooms: show("list"), room: show("conversation"), needsYou: show("list"), agentMap: show("list"),
  guide: show("conversation"), history: show("list"), memory: show("list"), importMemory: show("write"),
  nags: show("list"), modules: show("list"), preview: show("practice"), marketplace: show("list"),
  plugin: show("settings"), study: show("practice"), search: show("list"), command: show("list"),
  empty: show("list"), notifications: show("list"), settings: show("settings"), profile: show("settings"),
  preferences: show("settings"), aiKeys: show("settings"), integrations: show("settings"),
  privacy: show("settings"), founder: show("write"), billing: show("settings"), trial: show("settings"),
  approvals: show("list"),
  lifeRooms: show("list"), addons: show("list"), style: show("write"), play: show("practice"), hobby: show("step"), local: show("conversation"),
} satisfies Record<Screen, Record<Mode, string>>;

// Match the optional destinations in the running build.
export const screensByMode = Object.fromEntries(screens.map(screen => [screen, views[screen]])) as typeof views;

export type Job = { id: string; goal: string; status: string };
export type Jobs = () => Promise<{ runs: Job[] }>;
export const exampleJobs: Jobs = async () => ({
  runs: [{ id: "garden", goal: "Plan the garden", status: "running" }],
});

export function usageLabel(meta: unknown) {
  const { actualModel, model, provider, costUsd, byok } = (meta ?? {}) as Record<string, unknown>;
  const actual = typeof actualModel === "string" ? actualModel : model;
  const amount = byok ? "Billed by your provider" :
    typeof costUsd === "number" && Number.isFinite(costUsd) && costUsd >= 0
      ? costUsd > 0 && costUsd < 0.000001 ? "Under $0.000001" :
        new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 }).format(costUsd)
      : "Cost unavailable";
  return [typeof actual === "string" ? actual : "Model unavailable",
    typeof provider === "string" ? provider : "Provider unavailable", amount].join(" · ");
}
