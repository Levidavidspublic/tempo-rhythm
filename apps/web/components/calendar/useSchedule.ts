import { useEffect, useRef, useState } from "react";
import { type Item, type Range, unplanned } from "@/lib/calendar/schedule";
import { reason, type Row } from "@/lib/insforge/flow/contract";
import { callToday } from "../flow/Plan";
import type { SessionDrafts } from "../flow/Pages";
import { useFlow } from "../flow/ui";

type Snapshot = {
  key: string;
  revision: number;
  source: Row<"calendar_events">[];
  items: Item[];
  tasks: Row<"tasks">[];
  plans: Row<"day_plans">[];
};
function entry(row: Row<"calendar_events"> | Row<"time_blocks">): Item {
  return { ...row, id: row._id, version: row.updatedAt };
}
export function useSchedule(from: string, to: string) {
  const { uid, client, rows, mock, cal } = useFlow();
  const [data, set] = useState<Snapshot>();
  const [revision, refresh] = useState(0);
  const [message, tell] = useState("");
  const [earlierError, setEarlierError] = useState("");
  const [loadFailed, setFailed] = useState(false);
  // Every opening and dismissal ends the previous editor's ownership of feedback.
  const editor = useRef(0);
  const moves = useRef(new Map<string, Promise<void>>());
  function changeEditor() {
    editor.current++;
    tell("");
  }
  useEffect(
    () => () => {
      editor.current++;
    },
    []
  );
  const queue = useRef(Promise.resolve());
  const [busy, lock] = useState(false);
  const key = [uid, cal.timeZone, from, to].join("/");
  const source = rows.calendar_events;
  useEffect(() => {
    let live = true;
    async function load() {
      const [range, tasks, plans, blocks] = await Promise.all([
        mock
          ? Promise.all([
              client.list(uid, "time_blocks"),
              client.list(uid, "calendar_events"),
            ]).then(([blocks, events]) => ({
              blocks: blocks.map(entry),
              events: events.map(entry),
            }))
          : callToday<Range>("range", { from, to }),
        client.list(uid, "tasks"),
        client.list(uid, "day_plans"),
        client.list(uid, "time_blocks"),
      ]);
      if (!live) return;
      setFailed(false);
      set({
        key,
        source,
        revision,
        items: [...range.blocks, ...range.events],
        tasks: unplanned(tasks, blocks.map(entry)),
        plans,
      });
    }
    void load().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [key, from, to, uid, client, mock, source, revision]);
  function save(
    write: () => Promise<unknown>,
    finish: () => void,
    action: "move" | "event" | "create" = "create",
    movingId?: string
  ) {
    const owner = editor.current;
    const report = (text: string) => {
      if (editor.current === owner) tell(text);
    };
    const problem = (text: string) => {
      if (editor.current === owner) tell(text);
      else setEarlierError(text);
    };
    lock(true);
    const pending = queue.current.then(async () => {
      report("");
      const timer = action === "move" ? setTimeout(() => report("Saving…"), 500) : undefined;
      try {
        await write();
        if (editor.current === owner) {
          finish();
          tell("Saved");
        }
      } catch (error) {
        if (reason(error) === "stale" || reason(error) === "missing") {
          problem("This changed in another tab");
        } else if (error instanceof ScheduleNotice) {
          problem(error.message);
        } else if (reason(error) === "validation") {
          problem("Check the time and length.");
          return;
        } else {
          problem("Couldn’t confirm the save. Checking the calendar again.");
        }
      } finally {
        clearTimeout(timer);
      }
      refresh((n) => n + 1);
    });
    queue.current = pending;
    if (movingId) moves.current.set(movingId, pending);
    void pending.finally(() => {
      if (movingId && moves.current.get(movingId) === pending) moves.current.delete(movingId);
      if (queue.current === pending) lock(false);
    });
  }
  return {
    data: data?.key === key ? data : undefined,
    busy,
    loadFailed,
    refreshing:
      !loadFailed && (data?.key !== key || data.revision !== revision || data.source !== source),
    changeEditor,
    afterMove(id: string, show: () => void) {
      const owner = editor.current;
      const pending = moves.current.get(id);
      if (!pending) return show();
      void pending.then(() => {
        if (editor.current === owner) show();
      });
    },
    acknowledge(item: Item) {
      set(
        (current) =>
          current && {
            ...current,
            items: current.items.map((row) =>
              row.id === item.id && row.version < item.version ? { ...row, ...item } : row
            ),
          }
      );
    },
    save,
    earlierError,
    dismissError: () => setEarlierError(""),
    message,
    tell,
    retry: () => refresh((n) => n + 1),
  };
}

export class ScheduleNotice extends Error {}

// A response can outlive its editor. Reconcile the submitted words before the
// editor ownership check, without deleting another form's newer work.
export function confirmDraft(drafts: SessionDrafts | null, key: string, id: string, title: string) {
  const saved = drafts?.pages.get(key);
  if (!drafts || !saved) return;
  if (saved.inline !== id || saved.title.trim() !== title)
    throw new ScheduleNotice("The earlier version was saved. Your newer words are still here.");
  drafts.pages.delete(key);
  drafts.flush();
}
