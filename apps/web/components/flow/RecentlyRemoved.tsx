import { useEffect, useState } from "react";
import type { Backend } from "@/lib/insforge/flow/contract";
import { undoWindow } from "@/lib/insforge/flow/practice";
import { Button, useFlow } from "./ui";

type Pages = Awaited<ReturnType<Backend["recentlyRemovedPages"]>>;

export function RecentlyRemoved() {
  const { client, uid, rows, run } = useFlow();
  const [request, load] = useState(0);
  const [pages, set] = useState<Pages | "error">();
  useEffect(() => {
    if (!request) return;
    let active = true;
    const live = new Set(rows.notes.map(note => note._id));
    set(undefined);
    void client.recentlyRemovedPages(uid).then(
      result => { if (active) set(result.filter(page => !live.has(page.id))); },
      () => { if (active) set("error"); }
    );
    return () => { active = false; };
  }, [request, client, uid, rows.notes]);
  useEffect(() => {
    if (!request || !Array.isArray(pages) || !pages.length) return;
    const until = Math.min(...pages.map(page => page.at + undoWindow));
    const timer = setTimeout(() => set(pages.filter(page => page.at + undoWindow > Date.now())), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [request, pages]);
  return (
    <details onToggle={event => load(event.currentTarget.open ? 1 : 0)}>
      <summary>Recently removed</summary>
      <p>You can restore a page for five minutes after removing it.</p>
      {request > 0 && (pages === "error" ? (
        <p role="alert">Couldn’t load removed pages. <Button onClick={() => load(request + 1)}>Try again</Button></p>
      ) : !pages ? <output>Loading…</output> : !pages.length ? <p>No recently removed pages.</p> :
        pages.map(({ id, title, at }) => (
          <div className="row" key={id}>
            <bdi className="grow">{title}</bdi>
            <Button aria-label={"Restore " + title} onClick={() =>
              run(() => client.archive(uid, "notes", id, true, at))
            }>Restore</Button>
          </div>
        )))}
    </details>
  );
}
