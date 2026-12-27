import { CalendarDays, CheckSquare, House } from "lucide-react";
import { resolve, screenName } from "@/components/flow/routes";
import { Skeleton } from "@/components/ui/skeleton";
import { EntryWave } from "./EntryWave";
import "./access.css";
import "./entry-frame.css";

const items = [
  ["Today", House],
  ["Tasks", CheckSquare],
  ["Calendar", CalendarDays],
] as const;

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
        <nav aria-label="Workspace">
          {items.map(([item, Icon]) => (
            <span key={item} aria-current={title === item ? "page" : undefined}>
              <Icon size={20} aria-hidden="true" />
              {item}
            </span>
          ))}
        </nav>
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
    </main>
  );
}
