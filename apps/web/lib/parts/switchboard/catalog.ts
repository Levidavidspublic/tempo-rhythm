export type Environment = Readonly<Record<string, string | undefined>>;
export type Part = {
  contract: string | null;
  name: string;
  flag: string;
  settings: readonly string[];
  optional: readonly string[];
  paid: boolean;
  step: string;
  kitProof: string;
};

function row(contract: string | null, name: string, flag: string, settings: string[], paid: boolean,
  step: string, kitProof: string, optional: string[] = []): Part {
  return { contract, name, flag, settings, paid, step, kitProof, optional };
}

const account = ["TEMPO_SURFACE", "NEXT_PUBLIC_DATA_BACKEND", "NEXT_PUBLIC_INSFORGE_URL", "NEXT_PUBLIC_INSFORGE_ANON_KEY", "INSFORGE_API_KEY"];
const pending = "No kit result recorded";
const tour = "Walk passed at four widths · b8e6fa76";
// null means the assembly card does not identify a contract row. Never guess an ID.
export const parts: readonly Part[] = [
  row(null, "Switchboard", "NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD", [...account, "TEMPO_SWITCHBOARD_OWNER_ID"], false, "Download the names. Check a second admin gets a 404.", "Keyboard walk passed at four widths · b02e3702", ["TEMPO_SWITCHBOARD_PROOFS", "BETA_ALLOWLIST_EMAILS"]),
  row(null, "Welcome", "NEXT_PUBLIC_TEMPO_PART_WELCOME", account, false, "Tick a first step, undo and reopen Today.", tour),
  row(null, "Short lessons", "NEXT_PUBLIC_TEMPO_PART_EXPLAINERS", account, false, "Pause a lesson and save the four pictures.", tour),
  row(null, "Small games", "NEXT_PUBLIC_TEMPO_PART_GAMES", account, false, "Save a hard card. Reopen Study and clear the flag.", tour),
  row(null, "Tutor", "NEXT_PUBLIC_TEMPO_PART_TUTOR", account, false, "Open Tutor and check the help controls.", pending),
  row(null, "Study board", "NEXT_PUBLIC_TEMPO_PART_BOARD", account, false, "Open a board and move a card.", pending),
  row(null, "Screen sharing", "NEXT_PUBLIC_TEMPO_PART_SCREEN", account, false, "Share a test tab and stop sharing.", pending),
  row(null, "Lectures", "NEXT_PUBLIC_TEMPO_PART_LECTURE", account, false, "Open a lecture and check the notes.", pending),
  row(null, "Calm", "NEXT_PUBLIC_TEMPO_PART_CALM", account, false, "Open Calm and check the breathing controls.", pending),
  row(null, "Beside", "NEXT_PUBLIC_TEMPO_PART_FOCUS", account, false, "Start a focus session and stop it.", pending),
  row(null, "Workshop", "NEXT_PUBLIC_TEMPO_PART_WORKSHOP", account, false, "Stop a shared link and reload it in a private tab.", "Signed-in walk passed at two widths · Workshop card"),
  row(null, "Feedback", "NEXT_PUBLIC_TEMPO_PART_FEEDBACK", account, false, "Send offline. Reconnect and check for one report.", "Browser checks passed · 8714a9a6", ["TEMPO_FEEDBACK_RESEARCH_ID"]),
  row(null, "Reminders", "NEXT_PUBLIC_TEMPO_PART_REMINDERS", [...account, "TEMPO_CRON_SECRET", "TEMPO_VAPID_PUBLIC_KEY", "TEMPO_VAPID_PRIVATE_KEY", "TEMPO_VAPID_SUBJECT", "TEMPO_REMINDERS_ORIGIN"], false, "Defer a reminder, mark it done and undo.", "Deletion check passed · 1cc35141"),
  row("P03, P05, P06", "View modes", "NEXT_PUBLIC_TEMPO_PART_MODES", account, false, "Switch to Simple and undo. Reopen the page.", pending, ["TEMPO_AI_DAILY_BUDGET_USD"]),
  row("TASKS-06, TASKS-02", "Repeating tasks", "NEXT_PUBLIC_TEMPO_PART_REPEAT", account, false, "Finish a weekly task and check the next date.", pending),
  row("CAL-03, CAL-01", "Other calendars", "NEXT_PUBLIC_TEMPO_PART_CALENDARS", [...account, "BYOK_ENCRYPTION_KEY"], false, "Refresh a test calendar and check its dates.", pending),
  row("FIND-01, FIND-03, COACH-08, LATER-03", "Find everything", "NEXT_PUBLIC_TEMPO_PART_SEARCH", account, false, "Find an example task with a spelling mistake.", pending),
  row("CONNECT-06", "Mail and Telegram", "NEXT_PUBLIC_TEMPO_PART_MESSAGES", [...account, "TEMPO_CRON_SECRET", "TEMPO_MAIL_ADDRESS", "TEMPO_MAIL_API_KEY", "TEMPO_MAIL_SIGNING_KEY", "TEMPO_MAIL_URL", "TEMPO_TELEGRAM_BOT", "TEMPO_TELEGRAM_SECRET", "TEMPO_TELEGRAM_TOKEN"], true, "Use the mail fixture and check Capture once.", pending),
  row("P05, P06, P09, P10, P11", "Answer tools", "NEXT_PUBLIC_TEMPO_PART_ANSWERS", account, false, "Read an example answer aloud and stop.", pending),
  row("PRD F-09 (capture)", "Mind map", "NEXT_PUBLIC_TEMPO_PART_MAP", [...account, "NEXT_PUBLIC_CONTACT_EMAIL"], false, "Move a bubble, undo and reopen the map.", pending),
  row("STYLE-01, LETTER-01", "Writing tools", "NEXT_PUBLIC_TEMPO_PART_STYLE", account, false, "Compare two edits and undo the change.", pending),
  row(null, "Coaching skills", "NEXT_PUBLIC_TEMPO_PART_SKILLS", account, false, "Find a skill and practise privately.", pending, ["NEXT_PUBLIC_TEMPO_SKILLS_REPORT"]),
  row(null, "Medicine times", "NEXT_PUBLIC_TEMPO_PART_MEDTIMES", account, false, "Save a time and reopen the day.", pending),
  row(null, "Getting started", "NEXT_PUBLIC_TEMPO_PART_START", account, false, "Save a first choice and reopen it.", pending),
  row(null, "Play", "NEXT_PUBLIC_TEMPO_PART_PLAY", account, false, "Open the album and check print preview.", pending),
  row(null, "Life rooms", "NEXT_PUBLIC_TEMPO_PART_ROOMS", account, false, "Open a room and check its saved cards.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Accounts", "NEXT_PUBLIC_TEMPO_PART_ACCOUNTS", account, false, "Change a preference and reopen it.", pending),
  row(null, "Who does this", "NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE", account, false, "Open a task, choose a practice agent and read its answer.", pending),
  row(null, "A yes for your agents", "NEXT_PUBLIC_TEMPO_PART_AGENT_YES", account, false, "Open Agents and say no to an example request.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Agent keys", "NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT", account, true, "Make and withdraw an agent key.", pending),
  row(null, "What my agents know", "NEXT_PUBLIC_TEMPO_PART_AGENT_KNOWS", account, false, "Keep a suggestion and withdraw access.", pending, ["NEXT_PUBLIC_TEMPO_PART_WAYS"]),
  row(null, "One box", "NEXT_PUBLIC_TEMPO_PART_AGENT_BOX", account, false, "Type a wish and keep it as a task.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Workflows at a time", "NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN", [...account, "TEMPO_CRON_SECRET"], false, "Plan a workflow and stop all.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Workflows when something happens", "NEXT_PUBLIC_TEMPO_PART_AGENT_IF", [...account, "TEMPO_CRON_SECRET"], false, "Choose an event and stop all.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Next from your agents", "NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT", [...account, "TEMPO_CRON_SECRET"], false, "Open Agents and check that one thing is on top.", pending),
  row(null, "Add-ons", "NEXT_PUBLIC_TEMPO_PART_ADDONS", account, false, "Open the shelf and inspect an add-on.", pending),
  row(null, "AI connections", "NEXT_PUBLIC_TEMPO_PART_WAYS", account, true, "Check available connections without sending a prompt.", pending, ["TEMPO_WAYS_CLAUDE", "TEMPO_WAYS_CHATGPT"]),
  row(null, "Sorter", "NEXT_PUBLIC_TEMPO_PART_ROUTER", [], false, "Sort a sample item and review the suggestion.", pending),
  row(null, "Local tools", "NEXT_PUBLIC_TEMPO_PART_LOCAL", [], false, "Check the offline state without downloading a model.", pending),
  row(null, "Phone app", "NEXT_PUBLIC_TEMPO_PART_PHONEAPP", ["EXPO_PUBLIC_INSFORGE_URL"], false, "Open the day and check offline help.", pending),
  row(null, "Plans", "NEXT_PUBLIC_TEMPO_PART_PLANS", account, true, "Check the free plan with charging disabled.", pending, ["TEMPO_PLANS_OWNER_ID", "TEMPO_PLANS_CHARGING", "TEMPO_PLANS_ESSENTIAL_AI_CENTS", "TEMPO_PLANS_PLUS_AI_CENTS", "PADDLE_API_KEY", "PADDLE_WEBHOOK_SECRET", "NEXT_PUBLIC_PADDLE_CLIENT_TOKEN"]),
  row(null, "Looks", "NEXT_PUBLIC_TEMPO_PART_LOOKS", account, false, "Change the palette for this device and undo.", pending),
  row(null, "Journal", "NEXT_PUBLIC_TEMPO_PART_JOURNAL", account, false, "Write a private entry and reopen it.", pending),
  row(null, "Controls", "NEXT_PUBLIC_TEMPO_PART_CONTROLS", account, false, "Change a coaching preference and reload.", pending),
  row(null, "Owner", "NEXT_PUBLIC_TEMPO_PART_OWNER", [...account, "TEMPO_OWNER_ID"], false, "Check the owner panel and verify access is denied to a second person.", pending, ["TEMPO_TEST_REVISION", "TEMPO_LIVE_REVISION"]),
  row(null, "Goal dashboard", "NEXT_PUBLIC_TEMPO_PART_GOALBOARD", account, false, "Tick one item, undo it and reload.", pending),
  row(null, "Offline", "NEXT_PUBLIC_TEMPO_PART_OFFLINE", account, false, "Save a task offline and reconnect.", pending),
  row(null, "Help voice", "NEXT_PUBLIC_TEMPO_PART_HELP_VOICE", account, false, "Play a help line and check the phone numbers.", pending),
  row(null, "All agents", "NEXT_PUBLIC_TEMPO_PART_AGENTROOM", account, false, "Open Agents and read the list.", pending, ["NEXT_PUBLIC_TEMPO_CREW", "TEMPO_AGENT_TOOLS"]),
  row(null, "Agent talk", "NEXT_PUBLIC_TEMPO_PART_AGENTTALK", account, false, "Open one chat and one room, then stop.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Send a task", "NEXT_PUBLIC_TEMPO_PART_SENDTASK", account, false, "Give one item to a connected agent and accept the result.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Workflows", "NEXT_PUBLIC_TEMPO_PART_WORKFLOWS", account, false, "Save two steps, start them and stop.", pending, ["NEXT_PUBLIC_TEMPO_CREW"]),
  row(null, "Links", "NEXT_PUBLIC_TEMPO_PART_LINKS", account, false, "Type @ and some letters in a page, pick a task and open it.", pending),
  row(null, "Start something new", "NEXT_PUBLIC_TEMPO_PART_HOBBY", account, false, "Make a path, say yes and undo it.", pending),
  row(null, "New look", "NEXT_PUBLIC_TEMPO_PART_NEWLOOK", account, false, "Open Today by day and by night, then the menu behind your name.", pending),
  row(null, "Speaking", "NEXT_PUBLIC_TEMPO_PART_DICTATION", account, false, "Press a microphone, say one sentence and read it before you send.", pending),
  row(null, "The guide", "NEXT_PUBLIC_TEMPO_PART_GUIDE", account, false, "Open Tavi, take one tour and send him away.", pending),
  row(null, "Live voice", "NEXT_PUBLIC_TEMPO_PART_LIVEVOICE", account, false, "Download the voice, read one answer and delete the voice.", pending),
  row(null, "Roadmap", "NEXT_PUBLIC_TEMPO_PART_ROADMAP", account, false, "Save a path and reopen it.", pending),
];

function enabled(env: Environment, flag: string) {
  return env[flag] === "1";
}

// Only switches belong in Next's inlined environment. Never include a part's settings.
export function buildSwitches(env: Environment) {
  const flags = Object.fromEntries(parts.map(({ flag }) => [flag, enabled(env, flag) ? "1" : "0"]));
  return { ...flags, TEMPO_BUILD_PARTS: Object.keys(flags).filter(flag => flags[flag] === "1").join(",") };
}

export type Proofs = Readonly<Record<string, string>>;
export function report(env: Environment, proofs: Proofs = {}, catalog = parts) {
  return catalog.map(part => ({
    ...part,
    on: enabled(env, part.flag),
    checks: [...part.settings, ...part.optional].map(name => ({
      name, set: Boolean(env[name]?.trim()), optional: part.optional.includes(name),
    })),
    last: proofs[part.flag] ?? "No site check recorded",
  }));
}

export type Status = ReturnType<typeof report>[number];
export function names(rows: readonly Part[]) {
  return [...new Set(rows.flatMap(part => [part.flag, ...part.settings]))].sort().join("\n") + "\n";
}
