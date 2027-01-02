// The practice workspace on the calendar with a filled week. For pictures and browser tests; invented content only.
// ?empty ?view=Week ?theme=dark ?size=200 ?zone=… ?week=0 ?range=fail|slow
// ?live answers the addresses of the server here in the page, with two calendars from elsewhere. ?shared: others can read it.
import { createRoot } from "react-dom/client";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { uuid } from "@/lib/insforge/flow/contract";
import { calendar, shift } from "@/lib/insforge/flow/dates";
import { practice } from "@/lib/insforge/flow/practice";
import { Workspace } from "../../flow/App";
import { Sea } from "../../flow/glass/Sea";

const ask = new URLSearchParams(location.search);
const print = document.createElement("div");
document.documentElement.append(print);
createRoot(print).render(<Sea still />);
document.body.style.setProperty("background", "none", "important");
if (ask.get("size")) document.documentElement.style.fontSize = ask.get("size") + "%";

/** Days from today, start, end, words. A fifth value is a block of the day plan. */
const week: [number, string, string, string, boolean?][] = [
  [0, "09:00", "10:30", "Plan the launch @ Room 2"], [0, "11:30", "12:30", "Dentist @ Weizmann Street"], [0, "12:15", "13:15", "Lunch with Mum"],
  [0, "14:00", "14:15", "Call the bank"], [0, "16:00", "17:00", "Sourdough, step 3", true], [1, "09:00", "11:00", "Tester calls @ Online"], [1, "13:00", "14:00", "Groceries"],
  [1, "18:00", "19:30", "Karate @ Dojo"], [2, "09:00", "10:00", "Team talk"], [2, "10:15", "11:45", "Write the guide", true], [2, "12:00", "13:00", "שיעור מתמטיקה @ בית הספר"],
  [2, "13:15", "14:15", "Call the bank"], [2, "14:30", "16:30", "English lesson"], [3, "10:00", "11:30", "Fix the list"], [3, "23:00", "01:00", "Film night"],
  [4, "11:00", "12:00", "Maths hour"], [4, "15:00", "16:30", "Laundry and music"], [5, "10:00", "11:00", "Long walk"], [6, "17:00", "19:00", "Dinner, everyone"], [10, "10:00", "11:00", "Dentist"], [-4, "10:00", "11:00", "Old meeting"],
];
async function start() {
  const { client, account, signOut } = practice();
  const uid = account.user.id, zone = ask.get("zone") ?? "Asia/Jerusalem", cal = calendar(zone), today = cal.date();
  account.profile = await client.updateProfile(uid, { onboardedAt: 1, name: "Dana" });
  await client.create(uid, "user_preferences", {
    timeZone: zone, theme: ask.get("theme") === "dark" ? "dark" : "light", weekStartsOn: Number(ask.get("week") ?? 0) as 0 | 1 | 6,
    ...(ask.get("locale") === "he" && { locale: "he" as const }),
  });
  if (!ask.has("empty")) {
    for (const [by, from, to, title, block] of week) {
      const day = shift(today, by);
      const startsAtMs = cal.at(day, from), endsAtMs = cal.at(to < from ? shift(day, 1) : day, to);
      if (block) await client.writeTimeBlock(uid, { action: "create", id: uuid(), localDate: day, title, kind: "focus",
        startMinute: Number(from.slice(0, 2)) * 60 + Number(from.slice(3)), durationMinutes: (endsAtMs - startsAtMs) / 60000, startsAtMs, endsAtMs });
      else await client.create(uid, "calendar_events", { id: uuid(), title, startsAtMs, endsAtMs });
    }
    await client.create(uid, "calendar_events", { id: uuid(), title: "Grandma is here", startDate: today, endDate: shift(today, 2) });
    for (const title of ["Water the basil", "Answer Ronnie", "Buy flour"]) await client.create(uid, "tasks", { id: uuid(), title, status: "todo", priority: "medium", timeEstimate: 15 });
  }
  const { list } = client;
  const state = { range: ask.get("range") ?? "", write: "", late: 0, /** The list of events still tells what it told before. */ behind: false, others: ask.get("others") ?? "", sent: [] as string[] };
  client.list = async (owner, key) => {
    // Only the calendar reads tasks here, so the page around it still opens.
    if (key === "tasks" && state.range === "fail") throw Error("unavailable");
    if (key === "tasks" && state.range === "slow") await new Promise((done) => setTimeout(done, 60_000));
    return list(owner, key);
  };
  const { create } = client;
  client.create = async (owner, key, input) => {
    if (key === "calendar_events" && state.write === "fail") throw Error("unavailable");
    return create(owner, key, input);
  };
  let told: unknown;
  const live = ask.has("live");
  const day = (by: number, time: string) => cal.at(shift(today, by), time);
  const calendars = {
    revision: 1, rest: [], travel: 0, pause: 0, sharing: ask.has("shared"),
    feeds: [{ id: "f1", name: "Work calendar", colour: "Indigo", refreshed: Date.now(), broken: false, zone, entries: [{ title: "Board meeting", start: day(0, "18:00"), end: day(0, "19:00"), allDay: false }] }],
  };
  if (live) window.fetch = (async (url, init) => {
    const at = String(url), body = init?.body ? JSON.parse(String(init.body)) : {}, answer = (value: unknown, status = 200) => Response.json(value, { status });
    state.sent.push(at + " " + (body.op ?? body.change?.op ?? ""));
    if (at.endsWith("/api/parts/calendars")) return state.others === "fail" ? answer({}, 503) : answer(calendars);
    if (at.endsWith("/today") && body.op === "range") {
      if (state.range === "fail") return answer({ error: "unavailable" }, 503);
      const row = <T extends { _id: string; updatedAt: number }>(one: T) => ({ ...one, id: one._id, version: one.updatedAt });
      if (!state.behind || !told) told = { blocks: (await list(uid, "time_blocks")).map(row), events: (await list(uid, "calendar_events")).map(row) };
      return answer(told);
    }
    if (at.endsWith("/today") && body.op === "move") {
      const key = body.kind === "block" ? "time_blocks" : "calendar_events";
      const before = (await list(uid, key as "calendar_events")).find((row) => row._id === body.id);
      if (before?.updatedAt !== body.version) return answer({ error: "stale" }, 409);
      await client.update(uid, key as "calendar_events", body.id, { startsAtMs: body.startsAtMs, endsAtMs: body.endsAtMs });
      const one = (await list(uid, key as "calendar_events")).find((row) => row._id === body.id);
      // The server has saved it, and its answer is still on the way.
      if (state.late) await new Promise((done) => setTimeout(done, state.late));
      return answer({ item: { ...one, id: body.id, version: one?.updatedAt } });
    }
    if (at.endsWith("/reach")) return answer({ error: "unavailable" }, 503);
    return answer({});
  }) as typeof fetch;
  // ?away: the page is made before it is in the document, as the app does it after a check of who is there.
  const place = ask.has("away") ? document.createElement("div") : document.body;
  if (place !== document.body) {
    place.style.display = "contents";
    setTimeout(() => document.body.append(place), 700);
  }
  const root = createRoot(place);
  const open = (path: string) => root.render(
    <LocaleProvider><ThemeProvider>
      <Workspace session={{ status: "approved", client, account }} mock={!live} path={path} exit={signOut} invalidate={signOut} />
    </ThemeProvider></LocaleProvider>
  );
  if (ask.get("view")) localStorage.setItem("tempo-calendar-view:" + uid, ask.get("view")!);
  open("/calendar");
  return { open, state, takeAway: (id: string) => client.archive(uid, "calendar_events", id, false), events: () => list(uid, "calendar_events"), blocks: () => list(uid, "time_blocks") };
}
declare global { interface Window { calendarFixture: Awaited<ReturnType<typeof start>> } }
void start().then((fixture) => { window.calendarFixture = fixture; });
