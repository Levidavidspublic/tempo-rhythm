// Today and Tasks with invented tasks, in the real workspace, for tests and pictures. Nothing in the app imports it.
// `?tasks=full|none|many|later` chooses the list, `?locale=he` the language, `?small` a day with little strength, `?late` answers that take half a second. Every answer of the server is made here.
import { createRoot } from "react-dom/client";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { uuid } from "@/lib/insforge/flow/contract";
import { calendar, shift } from "@/lib/insforge/flow/dates";
import { practice } from "@/lib/insforge/flow/practice";
import { memoryStore } from "@/lib/projects/store";
import { Workspace } from "../flow/App";
import { Sea } from "../flow/glass/Sea";

const asked = new URLSearchParams(location.search);
const kind = asked.get("tasks") ?? "full";
const plain = [
  ["Water the basil", 2], ["Call the library", 10], ["Book the dentist", null], ["Send the kiln photos to Dana", 15],
  ["Write to the landlord about the kitchen tap that drips at night, and ask when somebody can come to look at it", 20],
  ["לקנות חלב ולהחזיר את הספר לדנה 17:00-18:30", null],
] as const;
const more = ["Pay the water bill", "Find the blue folder", "Charge the bike lights", "Return the parcel", "Ask Tom about Sunday", "Sort the post"];

/** The same invented person after a reload, as somebody who is signed in. */
function person() {
  const random = crypto.randomUUID;
  sessionStorage.fixturePerson ??= random.call(crypto);
  const id = sessionStorage.fixturePerson as `${string}-${string}-${string}-${string}-${string}`;
  crypto.randomUUID = () => id;
  const made = practice();
  crypto.randomUUID = random;
  return made;
}

async function mount() {
  const { client, account } = person();
  const uid = account.user.id;
  account.profile = await client.updateProfile(uid, { onboardedAt: 1, name: "Maya", fullName: "Maya" });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const cal = calendar(zone);
  const day = cal.date();
  await client.create(uid, "user_preferences", { timeZone: zone, locale: asked.get("locale") === "he" ? "he" : "en" });
  const ids: string[] = [];
  async function add(title: string, minutes: number | null, doOn: string | null, extra = {}) {
    const id = uuid();
    ids.push(id);
    await client.create(uid, "tasks", { id, title, status: "todo", priority: "medium", timeEstimate: minutes, ...extra });
    memoryStore.task(id, { userId: uid, doOn, title, status: "todo" });
  }
  if (kind === "later") await add("Water the basil", 2, shift(day, 1));
  else if (kind !== "none") {
    for (const [i, [title, minutes]] of plain.entries()) await add(title, minutes, i < 4 ? day : i === 4 ? shift(day, -2) : shift(day, 1));
    await add("Post the birthday card", 5, day, { status: "done", completedAt: Date.now() - 3600000 });
  }
  if (kind === "many")
    for (let i = 0; i < 30; i++) await add(more[i % 6] + (i < 6 ? "" : ` (${Math.floor(i / 6) + 1})`), i % 4 ? null : 15, i < 8 ? day : i < 20 ? null : shift(day, (i % 5) + 1));
  // The page was opened long after these were written down.
  const list = client.list;
  client.list = async (owner, key) => {
    if (asked.has("late")) await new Promise((done) => setTimeout(done, 150));
    const rows = await list(owner, key);
    return key === "tasks" ? rows.map((row) => (ids.includes(row._id) ? { ...row, createdAt: row.createdAt - 86400000 } : row)) : rows;
  };
  if (kind !== "none") {
    const at = (title: string, from: string, to: string) => client.create(uid, "calendar_events", {
      id: uuid(), title, startsAtMs: cal.at(day, from), endsAtMs: cal.at(day, to),
    } as never);
    await at("Dinner with Dana", "18:00", "19:00");
    await at("Evening walk", "20:00", "20:40");
    // ?crowd: more at one time than has room beside each other.
    if (asked.has("crowd")) for (const title of ["Choir", "Chess club", "Call with Noa", "Cook for the week", "Clay class"]) await at(title, "20:00", "20:40");
  }
  const answers: Record<string, () => Promise<unknown>> = {
    "today:open_day": async () => ({
      blocks: [], tasks: (await list(uid, "tasks")).filter((t) => t.status === "todo").slice(0, 3).map((t) => ({ id: t._id, title: t.title })),
      plan: { date: day, timezone: zone, doneKeys: [], mood: asked.has("small") ? 1 : null, mode: asked.has("small") ? "small" : "normal", undoUntil: null }, load: { minutes: 47, limit: 300 },
    }),
    "today:proposals.list": async () => ({ proposals: [] }),
    "today:stuck": async () => ({ firstStep: "Fill the small can at the tap.", minutes: 1 }),
    "reach:inbox": async () => ({ items: [] }),
    "reach:settings": async () => ({
      settings: { timezone: zone, morningAt: "08:00", eveningAt: "20:00", quietFrom: "22:00", quietTo: "07:00", maxPerDay: 3, browserOn: false, pausedUntil: null, slowed: false, pushKey: null },
      reminderTimes: [], coachOff: false, timer: true,
    }),
    "reach:quiet_read": async () => ({ rules: [], edge: "00:00", version: 1 }),
    "habits:": async () => ({ day, items: [], removed: [], mood: null, keep: null, seen: null, blocks: [] }),
    "capture:proposals.list": async () => ({ proposals: [] }),
  };
  // What comes back is kept beside the task, as on the server.
  const rhythms = new Map<string, Record<string, unknown>>();
  const repeats = async (change: { op: string; task?: { id: string; version: number } }) => {
    if (change.op === "save" && change.task) rhythms.set(change.task.id, { ...change.task, version: change.task.version + 1 });
    return {
      tasks: (await list(uid, "tasks")).filter((t) => t.status !== "cancelled").map((t) => ({
        id: t._id, version: 1, title: t.title, steps: [], status: t.status, completedAt: t.completedAt ?? null,
        dueAt: t.dueAt ?? null, dueOn: t.dueOn ?? null, series: null, ...rhythms.get(t._id),
      })),
    };
  };
  const real = window.fetch.bind(window);
  const sent: string[] = [];
  window.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (asked.has("late")) await new Promise((done) => setTimeout(done, 500));
    const area = /\/api\/flow\/([\w-]+)/.exec(url)?.[1];
    if (url.endsWith("/api/connect/agents")) return Response.json({ jobs: [], tools: [] });
    if (!area && !url.includes("/api/")) return real(input, init);
    const op = JSON.parse(String(init?.body || "{}")).op ?? "";
    sent.push(area + ":" + op);
    if (area === "repeat") return Response.json(await repeats(JSON.parse(String(init?.body))));
    const answer = answers[area + ":" + op] ?? answers[area + ":"];
    return answer ? Response.json(await answer()) : Response.json({ error: "missing", items: [], jobs: [], proposals: [] }, { status: url.includes("/api/rooms") ? 200 : 404 });
  }, { preconnect: fetch.preconnect });
  const print = document.createElement("div");
  document.documentElement.append(print);
  createRoot(print).render(<Sea still />);
  document.body.style.setProperty("background", "none", "important");
  const root = createRoot(document.body);
  const session = { status: "approved" as const, client, account };
  const open = (path: string) => root.render(
    <LocaleProvider>
      <ThemeProvider>
        <Workspace session={session} mock={false} path={path} exit={() => undefined} invalidate={() => undefined} />
      </ThemeProvider>
    </LocaleProvider>,
  );
  const archive = client.archive;
  let slow = 0;
  client.archive = async (...args) => {
    if (slow) await new Promise((done) => setTimeout(done, slow));
    return archive(...args);
  };
  const update = client.update;
  client.update = async (...args) => {
    if (slow) await new Promise((done) => setTimeout(done, slow));
    return update(...args);
  };
  const meet = (title: string, from: string, to: string) => client.create(uid, "calendar_events", { id: uuid(), title, startsAtMs: cal.at(day, from), endsAtMs: cal.at(day, to) } as never);
  return { open, ids, sent, meet, slow: (ms: number) => { slow = ms; }, tasks: () => client.list(uid, "tasks") };
}
declare global {
  interface Window { dayFixture: Awaited<ReturnType<typeof mount>> }
}
void mount().then((made) => {
  window.dayFixture = made;
  // The router of the app does this after every new address.
  const push = history.pushState.bind(history);
  history.pushState = (...args) => {
    push(...args);
    made.open(location.pathname);
  };
  window.addEventListener("popstate", () => made.open(location.pathname));
  made.open(location.pathname === "/" ? "/today" : location.pathname);
});
