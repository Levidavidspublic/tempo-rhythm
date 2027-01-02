export const testBackend = "https://x6g5k3tt.eu-central.insforge.app";
// Keep in sync with productionBackend in scripts/factory/hostinger-release.mjs.
export const productionBackend = "https://2idj6qn3.eu-central.insforge.app";

export function isTestSite(address: string | undefined, backend: string = testBackend) {
  return backend !== "" && backend !== productionBackend &&
    address?.trim().replace(/\/$/, "") === backend;
}

export const dictationFlag = "NEXT_PUBLIC_TEMPO_PART_DICTATION";
/** Speaking is on with an exact 1, and on the test site when nobody has set it. Every other value is off. The build
    of the page and the download before it ask the same question here. */
export function dictationWanted(env: Readonly<Record<string, string | undefined>>, testSite: boolean) {
  return env[dictationFlag] === "1" || (testSite && env[dictationFlag] === undefined);
}

/** Not here: ACCOUNTS CONTROLS ROUTER PLANS WAYS MESSAGES, nor GUIDE, the drawn guide, which nobody has ordered yet. Nor AGENT_CONNECT and AGENT_KNOWS, which do nothing without
    WAYS, nor AGENTTALK until a real agent has been seen answering. */
export const testSiteParts = [
  "NEXT_PUBLIC_TEMPO_PART_ADDONS",
  "NEXT_PUBLIC_TEMPO_PART_ANSWERS",
  "NEXT_PUBLIC_TEMPO_PART_BOARD",
  "NEXT_PUBLIC_TEMPO_PART_CALM",
  "NEXT_PUBLIC_TEMPO_PART_EXPLAINERS",
  "NEXT_PUBLIC_TEMPO_PART_FOCUS",
  "NEXT_PUBLIC_TEMPO_PART_GAMES",
  "NEXT_PUBLIC_TEMPO_PART_GOALBOARD",
  "NEXT_PUBLIC_TEMPO_PART_HELP_VOICE",
  "NEXT_PUBLIC_TEMPO_PART_JOURNAL",
  "NEXT_PUBLIC_TEMPO_PART_LECTURE",
  "NEXT_PUBLIC_TEMPO_PART_LOCAL",
  "NEXT_PUBLIC_TEMPO_PART_LOOKS",
  "NEXT_PUBLIC_TEMPO_PART_MODES",
  "NEXT_PUBLIC_TEMPO_PART_OFFLINE",
  "NEXT_PUBLIC_TEMPO_PART_PLAY",
  "NEXT_PUBLIC_TEMPO_PART_REPEAT",
  "NEXT_PUBLIC_TEMPO_PART_ROADMAP",
  "NEXT_PUBLIC_TEMPO_PART_ROOMS",
  "NEXT_PUBLIC_TEMPO_PART_SCREEN",
  "NEXT_PUBLIC_TEMPO_PART_SEARCH",
  "NEXT_PUBLIC_TEMPO_PART_SKILLS",
  "NEXT_PUBLIC_TEMPO_PART_START",
  "NEXT_PUBLIC_TEMPO_PART_STYLE",
  "NEXT_PUBLIC_TEMPO_PART_TUTOR",
  "NEXT_PUBLIC_TEMPO_PART_WELCOME",
  "NEXT_PUBLIC_TEMPO_PART_WORKSHOP",
  "NEXT_PUBLIC_TEMPO_PART_FEEDBACK",
  "NEXT_PUBLIC_TEMPO_PART_MAP",
  "NEXT_PUBLIC_TEMPO_PART_CALENDARS",
  "NEXT_PUBLIC_TEMPO_PART_MEDTIMES",
  "NEXT_PUBLIC_TEMPO_PART_REMINDERS",
  "NEXT_PUBLIC_TEMPO_PART_OWNER",
  "NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD",
  "NEXT_PUBLIC_TEMPO_PART_PHONEAPP",
  "NEXT_PUBLIC_TEMPO_PART_HOBBY",
  "NEXT_PUBLIC_TEMPO_PART_LINKS",
  "NEXT_PUBLIC_TEMPO_PART_AGENTROOM",
  "NEXT_PUBLIC_TEMPO_PART_SENDTASK",
  "NEXT_PUBLIC_TEMPO_PART_WORKFLOWS",
  "NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN",
  "NEXT_PUBLIC_TEMPO_PART_AGENT_IF",
  "NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT",
  "NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE",
  "NEXT_PUBLIC_TEMPO_PART_AGENT_YES",
  "NEXT_PUBLIC_TEMPO_PART_AGENT_BOX",
  "NEXT_PUBLIC_TEMPO_PART_NEWLOOK",
  "NEXT_PUBLIC_TEMPO_PART_DICTATION",
  "NEXT_PUBLIC_TEMPO_PART_LIVEVOICE",
] as const;
