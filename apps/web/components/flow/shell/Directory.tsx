import { portrait } from "../glass/portraits";
import { useRef, useState } from "react";
import { Activity, AlarmClock, Bell, BookMarked, Brain, Briefcase, Cable, ChartColumn, Clock, Cloud, CreditCard, Database, Feather, FilePlus, Files, Flag, Gauge, GraduationCap, History, House, KeyRound, LayoutTemplate, Mail, MessagesSquare, Moon, Network, Notebook, PencilRuler, PersonStanding, Repeat, ScrollText, Settings, Shield, Star, Target, Timer, User, Wind, BookOpen, CalendarDays, CalendarCheck, Folder, ListChecks, CircleAlert, NotebookPen, Search, CheckSquare, Compass, Inbox, MessageSquare, SlidersHorizontal, Sun, type LucideIcon } from "lucide-react";
import { routes, screenName, type Screen } from "../routes";
import { Button, Empty, Field, useFlow } from "../ui";
import { places } from "./places";

export type Entry = Screen | "mailbox" | "updates";
export function entries(mock: boolean, admin: boolean) {
  return [...places(mock, admin), "updates", "mailbox"] as Entry[];
}
export function label(key: Entry) {
  if (key === "mailbox") return "Private mailbox";
  if (key === "updates") return "Updates";
  return screenName(key);
}
const groups: [string, LucideIcon, Entry[]][] = [
  ["Your day", Sun, ["notifications", "needsYou", "today", "dump", "calendar", "plan", "tasks", "notes", "coach", "search"]],
  ["Planning", CheckSquare, ["projects", "priority", "energy", "checklists", "tracking", "beside", "goals", "progress"]],
  ["Writing and study", BookOpen, ["newPage", "daily", "weekly", "journal", "study", "templates", "builder", "sketch"]],
  ["Habits and reflection", CalendarDays, ["habits", "routines", "movement", "breathwork", "insights", "activity"]],
  ["Coach and agents", MessageSquare, ["chat", "history", "jobs", "rooms", "agentMap", "updates", "guide", "memory", "importMemory"]],
  ["Settings", SlidersHorizontal, ["settings", "profile", "preferences", "nags", "privacy", "integrations", "aiKeys", "billing", "trial", "approvals"]],
];

function group(key: Entry) {
  return groups.find(([, , keys]) => keys.includes(key));
}

const icons: Partial<Record<Entry, LucideIcon>> = {
    notifications: Inbox, needsYou: CircleAlert, tasks: CheckSquare, calendar: CalendarDays,
    plan: CalendarCheck, notes: BookOpen, dump: Cloud, coach: MessageSquare,
    projects: Folder, search: Search, checklists: ListChecks,
    today: Sun, priority: Flag, energy: Gauge, tracking: Timer, goals: Target, progress: ChartColumn,
    newPage: FilePlus, daily: NotebookPen, weekly: Notebook, journal: Feather, study: GraduationCap,
    templates: LayoutTemplate, builder: Files, sketch: PencilRuler, habits: Star, routines: Repeat,
    movement: PersonStanding, breathwork: Wind, insights: Moon, activity: Activity,
    chat: MessagesSquare, history: History, jobs: Briefcase, rooms: House, agentMap: Network,
    updates: Bell, guide: BookMarked, memory: Brain, importMemory: Database, settings: Settings,
    profile: User, nags: AlarmClock, privacy: Shield, integrations: Cable, aiKeys: KeyRound,
    billing: CreditCard, trial: Clock, approvals: ScrollText, mailbox: Mail,
};

export function PlaceIcon({ entry }: { entry: Entry }) {
  const Icon = icons[entry] ?? group(entry)?.[1] ?? Compass;
  return <Icon size={17} aria-hidden="true" />;
}

function PrintPicture({entry}:{entry:Entry}){
 const seed=Array.from(entry).reduce((total,letter)=>total*31%997+letter.charCodeAt(0),0);
 const peak=26+seed%82;
 return <span aria-hidden="true" className="print-picture">
 <svg viewBox="0 0 160 94" preserveAspectRatio="xMidYMid slice">
 <rect width="160" height="94" fill={"var(--"+["w1b","sky3","w3b","w2b"][seed%4]+")"}/>
 <circle cx={peak<80?137:24} cy={18+seed%24} r="12" fill="var(--sun)" stroke="var(--key)"/>
 <path d={"M0 82 L"+peak+" 56 L160 85Z"} fill="var(--w2)" stroke="var(--key)" opacity=".55"/>
 <path d="M0 75q20-16 40 0t40 0 40 0 40 0V94H0Z" fill="var(--w4b)" stroke="var(--foam)" strokeWidth="1.25"/>
 </svg>
 {entry === "coach" ? <img src={portrait("Liora")} alt="" loading="lazy"/> : <PlaceIcon entry={entry}/>}
 </span>
}

export function rank(key: Entry, input: string) {
  const query = input.trim().toLowerCase();
  const names = [label(key)];
  if (key !== "mailbox" && key !== "updates") names.push(routes[key].en);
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
              <h2>{heading}</h2>
              <div className="tiles palette-list">
                {keys.map((key) => {
                  const count = key === "mailbox" || key === "updates" ? undefined : counts?.[key];
                  return (
                    <Button
                      key={key}
                      className="quiet-button"
                      aria-label={label(key)}
                      aria-current={key === current ? "page" : undefined}
                      aria-description={count ? `${count} waiting` : undefined}
                      onClick={() => choose(key)}
                    >
                      <PrintPicture entry={key}/><span className="line"><PlaceIcon entry={key} />{label(key)}</span>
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
