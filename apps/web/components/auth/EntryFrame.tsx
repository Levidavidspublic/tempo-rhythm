import { BookOpen, CheckSquare, type LucideIcon, MessageSquare, Plus, Sun } from "lucide-react";
import { resolve, type Screen, screenName } from "@/components/flow/routes";
import { Skeleton } from "@/components/ui/skeleton";
import { EntryWave } from "./EntryWave";
import "./access.css";
import "./entry-frame.css";

// Keep the initial bundle independent of the workspace. The parity test renders both menus.
const items: [Screen, LucideIcon, Screen[]][] = [
  ["today", Sun, ["today", "weekly", "daily", "journal", "insights", "activity", "notifications", "dump"]],
  ["tasks", CheckSquare, [
    "tasks", "priority", "energy", "checklists", "goals", "goal", "progress", "projects",
    "project", "board", "nags",
  ]],
  ["dump", Plus, []],
  ["notes", BookOpen, ["notes", "page", "newPage", "study"]],
  ["coach", MessageSquare, [
    "coach", "chat", "jobs", "rooms", "room", "needsYou", "agentMap", "guide", "history",
  ]],
];

export function EntryFrame({ path }: { path: string }) {
  const route = resolve(path);
  const title = route?.valid ? screenName(route.screen) : "Tempo Flow";
  return (
    <main data-entry-frame="" aria-busy="true" dir="ltr" lang="en">
      <header>
        <div className="entry-brand">
          <span className="access-mark" aria-hidden="true" />
          Tempo Flow
        </div>
      </header>
      <section>
        <h1>{title}</h1>
        <output>Opening Tempo…</output>
        <div className="entry-preview" aria-hidden="true">
          <Skeleton className="h-8 w-3/5 animate-none" />
          <Skeleton className="h-4 w-4/5 animate-none" />
          <Skeleton className="h-4 w-2/5 animate-none" />
        </div>
        <EntryWave />
      </section>
      <div className="entry-lines" aria-hidden="true">
        <Skeleton className="h-6 w-1/3 animate-none" />
        <Skeleton className="h-4 w-4/5 animate-none" />
        <Skeleton className="h-4 w-3/5 animate-none" />
      </div>
      <nav aria-label="Main">
        {items.map(([key, Icon, screens]) => (
          <span
            key={key}
            aria-current={key === route?.screen ? "page" : undefined}
            data-selected={!!route && screens.includes(route.screen)}
          >
            {key === "dump" ? (
              <Icon size={28} role="img" aria-label="Empty your head" />
            ) : (
              <>
                <Icon size={20} aria-hidden="true" />
                {screenName(key)}
              </>
            )}
          </span>
        ))}
      </nav>
    </main>
  );
}
