import { useEffect, useRef, useState } from "react";
import { type Item, type Range, unplanned } from "@/lib/calendar/schedule";
import { reason, type Row } from "@/lib/insforge/flow/contract";
import { callToday } from "../flow/Plan";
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
  const [loadFailed, setFailed] = useState(false);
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
    close: () => void,
    action: "move" | "event" | "create" = "create"
  ) {
    lock(true);
    const pending = queue.current.then(async () => {
      tell("");
      const timer = action === "move" ? setTimeout(() => tell("Saving…"), 500) : undefined;
      try {
        await write();
        close();
        tell("Saved");
      } catch (error) {
        if (reason(error) === "stale" || reason(error) === "missing") {
          if (action !== "event") close();
          tell("This changed in another tab");
        } else if (error instanceof ScheduleNotice) {
          tell(error.message);
        } else if (reason(error) === "validation") {
          tell("Check the time and length.");
          return;
        } else {
          tell("Couldn’t confirm the save. Checking the calendar again.");
        }
      } finally {
        clearTimeout(timer);
      }
      refresh((n) => n + 1);
    });
    queue.current = pending;
    void pending.finally(() => {
      if (queue.current === pending) lock(false);
    });
  }
  return {
    data: data?.key === key ? data : undefined,
    busy,
    loadFailed,
    refreshing:
      !loadFailed && (data?.key !== key || data.revision !== revision || data.source !== source),
    afterWrites: (show: () => void) => queue.current.then(show),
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
    message,
    tell,
    retry: () => refresh((n) => n + 1),
  };
}

export class ScheduleNotice extends Error {}
