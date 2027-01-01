import { useEffect, useState } from "react";
import type { Backend } from "@/lib/insforge/flow/contract";
import { undoWindow } from "@/lib/insforge/flow/practice";
import { Button, useFlow } from "./ui";

type Pages = Awaited<ReturnType<Backend["recentlyRemovedPages"]>>;

export function RecentlyRemoved() {
  const { client, uid, rows, run } = useFlow();
  const [open, show] = useState(false);
  const [pages, set] = useState<Pages | "error">();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    set(undefined);
    void client.recentlyRemovedPages(uid).then(
      result => { if (active) set(result); },
      () => { if (active) set("error"); }
    );
    return () => { active = false; };
  }, [open, client, uid, rows.notes, attempt]);
  useEffect(() => {
    if (!open || !Array.isArray(pages) || !pages.length) return;
    const until = Math.min(...pages.map(page => page.at + undoWindow));
    const timer = setTimeout(() => set(pages.filter(page => page.at + undoWindow > Date.now())), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [open, pages]);
  return (
    <details onToggle={event => show(event.currentTarget.open)}>
      <summary>Recently removed</summary>
      <p>You can restore a page for five minutes after removing it.</p>
      {open && (pages === "error" ? (
        <p role="alert">Couldn’t load removed pages. <Button onClick={() => retry(attempt + 1)}>Try again</Button></p>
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
