import { ChooseTime } from "@/lib/calendar/overlap";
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
    const owner = ++editor.current;
    tell("");
    return () => owner === editor.current;
  }
  useEffect(
    () => () => {
      editor.current++;
    },
    []
  );
  const submitting = useRef<number | null>(null);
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
    // React may not have painted the disabled button before a second submit.
    if (!movingId) {
      if (submitting.current === owner) return;
      submitting.current = owner;
    }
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
        } else if (error instanceof ScheduleNotice || error instanceof ChooseTime) {
          problem(error.message);
        } else if (reason(error) === "validation") {
          problem(invalidTime);
          return;
        } else {
          problem("Couldn’t confirm the save. Checking the calendar again.");
        }
      } finally {
        if (!movingId && submitting.current === owner) submitting.current = null;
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

export const skippedTime = "That time does not exist on this day. Choose another time.";
export const invalidTime = "Check the time and length.";
export const removedDraft = "This was removed in the meantime. Save again to add it as a new one.";
export const checkFailed = "Couldn’t check the saved row. Your draft is still here. Try again.";

// A copied tab shares the create ID but not subsequent session draft changes.
// Keep only recent IDs, never the form contents. A definite first refusal
// leaves no receipt, so another refusal cannot imply deletion.
const recent = new Set<string>();
function sentBefore(uid: string, id: string, remember = false) {
  const key = "tempo-calendar-sent:" + uid;
  const token = key + ":" + id;
  if (remember) {
    recent.add(token);
    if (recent.size > 128) recent.delete(recent.values().next().value!);
  }
  try {
    const ids = (localStorage.getItem(key) ?? "").split(",");
    if (remember) localStorage.setItem(key, [...ids.slice(-127), id].join(","));
    return ids.includes(id) || recent.has(token);
  } catch {
    return recent.has(token);
  }
}

// A refusal can be a retry of an earlier successful write. Only a complete
// match in this account confirms it. Transport failure proves no deletion.
export async function verifyDraft<T extends { updatedAt: number }>(
  write: () => Promise<unknown>,
  read: () => Promise<T | undefined>,
  expected: Partial<T>,
  version: number | undefined,
  uid: string,
  id: string,
  resetId: (wasRemoved: boolean) => void,
  conflict: (row: T) => string
) {
  let refusal: unknown;
  try {
    await write();
    if (version === undefined) sentBefore(uid, id, true);
  } catch (error) {
    if (!["stale", "missing", "conflict", "validation"].includes(reason(error))) {
      if (version === undefined && ["unconfirmed", "unavailable"].includes(reason(error)))
        sentBefore(uid, id, true);
      throw error;
    }
    refusal = error;
  }
  const row = await read().catch(() => {
    throw new ScheduleNotice(checkFailed);
  });
  if (!row) {
    if (!refusal) throw new ScheduleNotice(checkFailed);
    // History may be unavailable. It only determines what we can tell the user.
    const wasRemoved = version !== undefined || sentBefore(uid, id);
    resetId(wasRemoved);
    throw new ScheduleNotice(
      wasRemoved ? removedDraft : "Couldn’t save this. Check it and try again."
    );
  }
  if (reason(refusal) === "validation" && row.updatedAt === version)
    throw new ScheduleNotice(invalidTime);
  if (Object.entries(expected).some(([field, value]) => (row[field as keyof T] ?? null) !== value))
    throw new ScheduleNotice(conflict(row));
  return row;
}

// Read the live form as well as the tab draft. Time-only changes deliberately
// have no tab entry, but must survive an acknowledgement while still open.
export function changedDuringSave(element: HTMLFormElement, sent: FormData) {
  if (!element.isConnected) return "";
  const live = new FormData(element);
  if (live.get("title") !== sent.get("title")) return "words";
  return [...sent.keys(), ...live.keys()].some((key) => live.get(key) !== sent.get(key))
    ? "time"
    : "";
}

export async function confirmDraft(
  drafts: SessionDrafts | null,
  key: string,
  id: string,
  element: HTMLFormElement,
  sent: FormData,
  advance: () => Promise<void>
) {
  const saved = drafts?.pages.get(key);
  const storedTimeChanged = saved?.fields && ["date", "time", "length"].some(
    (field) => (saved.fields?.[field] ?? null) !== sent.get(field)
  );
  const changed = changedDuringSave(element, sent) || (storedTimeChanged ? "time" : "");
  if (changed || (saved && (saved.inline !== id || saved.title !== sent.get("title")))) {
    if (element.isConnected) await advance();
    throw new ScheduleNotice(
      changed === "time"
        ? "The earlier version was saved. Your newer time is still here."
        : "The earlier version was saved. Your newer words are still here."
    );
  }
  if (saved && drafts) {
    drafts.pages.delete(key);
    drafts.flush();
  }
}
