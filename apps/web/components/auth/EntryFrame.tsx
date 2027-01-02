import { resolve, screenName } from "@/components/flow/routes";
import { Skeleton } from "@/components/ui/skeleton";
import "./entry-frame.css";

export function EntryFrame({ path }: { path: string }) {
  const route = resolve(path);
  return (
    <main data-entry-frame="" aria-busy="true" dir="ltr" lang="en">
      <section>
        <h1>{route?.valid ? screenName(route.screen) : "Tempo Flow"}</h1>
        <output>Opening Tempo…</output>
        <div aria-hidden="true">
          <Skeleton className="w-3/5 animate-none" />
          <Skeleton className="w-4/5 animate-none" />
          <Skeleton className="w-2/5 animate-none" />
        </div>
      </section>
    </main>
  );
}
