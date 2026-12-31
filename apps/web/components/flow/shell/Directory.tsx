import { useRef, useState } from "react";
import { BookOpen, CalendarDays, CalendarCheck, Folder, ListChecks, CircleAlert, NotebookPen, Search, CheckSquare, Compass, Inbox, MessageSquare, SlidersHorizontal, Sun, type LucideIcon } from "lucide-react";
import { routes, screenName, type Screen } from "../routes";
import { Button, Empty, Field, useFlow } from "../ui";
import { places } from "./places";

export type Entry = Screen | "mailbox" | "updates" | "reminders" | "feedback";
export function entries(mock: boolean, admin: boolean) {
  const list: Entry[] = [...places(mock, admin), "updates", "mailbox"];
  if (!mock && process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS === "1") list.push("reminders");
  if (!mock && process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK === "1") list.push("feedback");
  return list;
}
export function label(key: Entry) {
  if (key === "reminders") return "My reminders";
  if (key === "feedback") return "Tell us";
  if (key === "mailbox") return "Private mailbox";
  if (key === "updates") return "Updates";
  return screenName(key);
}
const groups: [string, LucideIcon, Entry[]][] = [
  ["Your day", Sun, ["notifications", "needsYou", "today", "dump", "calendar", "plan", "tasks", "reminders", "notes", "coach", "search"]],
  ["Planning", CheckSquare, ["projects", "priority", "energy", "checklists", "tracking", "beside", "goals", "progress"]],
  ["Writing and study", BookOpen, ["newPage", "workshop", "daily", "weekly", "journal", "study", "tutor", "templates", "builder", "sketch"]],
  ["Habits and reflection", CalendarDays, ["habits", "routines", "movement", "breathwork", "insights", "activity"]],
  ["Coach and agents", MessageSquare, ["chat", "history", "jobs", "rooms", "agentMap", "updates", "guide", "memory", "importMemory"]],
  ["Settings", SlidersHorizontal, ["settings", "profile", "preferences", "nags", "privacy", "integrations", "aiKeys", "billing", "trial", "approvals", "feedback"]],
];

function group(key: Entry) {
  return groups.find(([, , keys]) => keys.includes(key));
}

const icons: Partial<Record<Entry, LucideIcon>> = {
    notifications: Inbox, needsYou: CircleAlert, tasks: CheckSquare, calendar: CalendarDays,
    plan: CalendarCheck, notes: BookOpen, dump: NotebookPen, coach: MessageSquare,
    projects: Folder, search: Search, checklists: ListChecks,
};

export function PlaceIcon({ entry }: { entry: Entry }) {
  const Icon = icons[entry] ?? group(entry)?.[1] ?? Compass;
  return <Icon size={17} aria-hidden="true" />;
}

export function rank(key: Entry, input: string) {
  const query = input.trim().toLowerCase();
  const names = [label(key)];
  if (key === "feedback") names.push("Feedback", "Something is off");
  else if (key === "workshop") names.push("Make a document");
  else if (key !== "mailbox" && key !== "updates" && key !== "reminders") names.push(routes[key].en);
  return Math.max(...names.map((name) => {
    const text = name.toLowerCase();
    if (text === query) return 4;
    if (text.startsWith(query)) return 3;
    if (text.includes(" " + query)) return 2;
    return text.includes(query) ? 1 : 0;
  }));
}

export function matchingPlaces(all: Entry[], query: string) {
  return query.trim()
    ? all.filter((key) => rank(key, query)).sort((a, b) => rank(b, query) - rank(a, query))
    : all;
}

export function Directory({ choose }: { choose: (key: Entry) => void }) {
  const { mock, account } = useFlow();
  return <DestinationList choose={choose} list={entries(mock, !!account.access?.isAdmin)} />;
}
const learning = [
  ...(process.env.NEXT_PUBLIC_TEMPO_PART_WELCOME === "1" ? [["Welcome tour", "/today?tour=1"]] : []),
  ...(process.env.NEXT_PUBLIC_TEMPO_PART_EXPLAINERS === "1" ? [["Short lessons", "/explainers"]] : []),
  ...(process.env.NEXT_PUBLIC_TEMPO_PART_GAMES === "1" ? [["Small games", "/study/games"]] : []),
];

export type Counts = Partial<Record<Screen, number>>;
export function DestinationList({
  choose,
  list: all,
  counts,
  current,
}: {
  choose: (key: Entry) => void;
  list: Entry[];
  counts?: Counts;
  /** Where the person is now. */
  current?: Screen;
}) {
  const [query, search] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const list = matchingPlaces(all, query);
  const links = learning.filter(([name]) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const headings = query.trim() ? ["Matches"] : [...groups.map(([name]) => name), "Explore"];
  return (
    <>
      <Field
        ref={input}
        type="search"
        label="Search"
        placeholder="Find a screen"
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      <div className="stack">
        {!!links.length && (
          <div className="stack">
            <h3>Learn and practice</h3>
            <div className="tiles palette-list">
              {links.map(([name, href]) => (
                <a key={href} href={href} className="tp-btn quiet-button">
                  <span className="line"><BookOpen size={17} aria-hidden="true" />{name}</span>
                </a>
              ))}
            </div>
          </div>
        )}
        {headings.map((heading) => {
          const keys = list.filter((key) => query.trim() || (group(key)?.[0] ?? "Explore") === heading);
          if (!keys.length) return null;
          return (
            <div key={heading} className="stack">
              <h3>{heading}</h3>
              <div className="tiles palette-list">
                {keys.map((key) => {
                  const count = key === "mailbox" || key === "updates" || key === "reminders" || key === "feedback" ? undefined : counts?.[key];
                  return (
                    <Button
                      key={key}
                      className="quiet-button"
                      aria-label={label(key)}
                      aria-current={key === current ? "page" : undefined}
                      aria-description={count ? `${count} waiting` : undefined}
                      onClick={() => choose(key)}
                    >
                      <span className="line"><PlaceIcon entry={key} />{label(key)}</span>
                      {!!count && <span className="menu-count">{count}</span>}
                    </Button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {!list.length && !links.length && <Empty action={{ label: "Clear search", onClick: () => {search(""); input.current?.focus();} }}>Try another screen name.</Empty>}
    </>
  );
}
