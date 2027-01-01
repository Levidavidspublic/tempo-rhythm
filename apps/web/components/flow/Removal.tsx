import { Fragment, type MouseEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Quiet } from "@/components/look";
import { useNewLook } from "@/components/look/mark";
import type { Backend } from "@/lib/insforge/flow/contract";
import { undoWindow } from "@/lib/insforge/flow/practice";
import { Button, useFlow } from "./ui";

type Slot = { id: string; index: number; height: number; group: string; at?: number; expired?: boolean };

// A reload may finish before the second tap. Keep only the gesture, never the row or its text.
const gesture = "tempo:last-remove-press";
function repeated(event: MouseEvent) {
  if (!event.detail) return false;
  const { clientX: x, clientY: y } = event;
  const now = Date.now();
  try {
    const previous = JSON.parse(sessionStorage.getItem(gesture) ?? "null");
    if (previous && now >= previous.time && now - previous.time < 700 &&
      Math.hypot(previous.x - x, previous.y - y) < 24) return true;
    sessionStorage.setItem(gesture, JSON.stringify({ x, y, time: now }));
  } catch { /* The row itself stays in place even without tab storage. */ }
  return event.detail > 1;
}

/** What was removed from a list and can still come back. Only ids and places, never words. */
function keep() {
  let slots: Slot[] = [];
  const seen = new Set<() => void>();
  return {
    now: () => slots,
    set(change: (current: Slot[]) => Slot[]) {
      slots = change(slots);
      for (const tell of seen) tell();
    },
    watch(tell: () => void) {
      seen.add(tell);
      return () => { seen.delete(tell); };
    },
  };
}
// One client belongs to one signed-in session, so nobody else can reach these places.
const places = new WeakMap<Backend, Map<string, ReturnType<typeof keep>>>();
function placeOf(client: Backend, key: string) {
  const all = places.get(client) ?? new Map<string, ReturnType<typeof keep>>();
  places.set(client, all);
  const place = all.get(key) ?? keep();
  all.set(key, place);
  return place;
}

/** Takes one row away. `row` is its line on the screen, so the place keeps its height. */
export type Remove = (row?: Element | null) => void;

export function useRemovalRows(resource: "notes" | "tasks" | "flow_items") {
  const { client, uid, run, rows, screen, id: open } = useFlow();
  const fresh = useNewLook();
  const [own] = useState(keep);
  // In the new look the place outlives the screen: whoever comes back within the time still finds Undo there.
  const place = fresh ? placeOf(client, [resource, screen, screen === "project" || screen === "board" ? open : ""].join()) : own;
  const slots = useSyncExternalStore(place.watch, place.now, place.now);
  const set = place.set;
  const [failed, report] = useState("");
  const focus = useRef("");
  const live = rows[resource];

  // A restore from Recently removed also replaces the slot with the live row.
  useEffect(() => {
    // Only when the rows were read again: right after a removal the old rows are still here.
    set(current => {
      const left = current.filter(slot => !slot.at || !live.some(row => row._id === slot.id));
      return left.length === current.length ? current : left;
    });
  }, [live, set]);
  useEffect(() => {
    const active = slots.filter(slot => slot.at && !slot.expired);
    if (!active.length) return;
    const until = Math.min(...active.map(slot => slot.at! + undoWindow));
    const timer = setTimeout(() => set(current => current.map(slot =>
      slot.at && slot.at + undoWindow <= Date.now() ? { ...slot, expired: true } : slot
    )), Math.max(0, until - Date.now()));
    const undo = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey ||
        event.defaultPrevented || event.repeat || event.key.toLowerCase() !== "z" ||
        document.querySelector('[role="dialog"]') ||
        document.activeElement?.closest("input,textarea,select,[contenteditable],[role=textbox]")) return;
      const button = document.getElementById("restore-" + active.at(-1)!.id);
      if (!button) return;
      event.preventDefault();
      button.click();
    };
    window.addEventListener("keydown", undo, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", undo, true);
    };
  }, [slots, set]);

  function draw<T extends { _id: string }>(
    items: T[], render: (item: T, remove: ReactNode, take: Remove) => ReactNode, group = "",
    /** The place is a line of Rows. */
    line = false,
  ) {
    const held = slots.filter(slot => slot.group === group);
    const list = items.filter(item => !held.some(slot => slot.id === item._id));
    const result: (T | Slot)[] = [...list];
    for (const slot of held.slice().sort((a, b) => a.index - b.index)) result.splice(slot.index, 0, slot);
    return result.map((item, index) => {
      if (!("_id" in item)) {
        const { id, at, height, expired } = item;
        const words = !at ? "Removing…" : expired ? "Removed. Undo expired." : "Removed.";
        const restore = (button: HTMLButtonElement | null) => {
          if (button && focus.current === id && !button.matches(":disabled")) {
            focus.current = "";
            if (document.activeElement === document.body) button.focus({ preventScroll: true });
          }
        };
        const back = (event: MouseEvent) => {
          if (!repeated(event)) run(() => client.archive(uid, resource, id, true, at));
        };
        if (line) return (
          <li key={id} className="look-row look-gone" data-task={resource === "tasks" ? id : undefined} style={{ minHeight: height }}>
            <output className="look-row-words">{words}</output>
            {at && !expired && <Quiet id={"restore-" + id} ref={restore} onKeyDown={stopRepeat} onClick={back}>Undo</Quiet>}
          </li>
        );
        return (
          <div key={id} className={resource === "notes" ? "row note-row" : "row"}
            data-task={resource === "tasks" ? id : undefined} style={{ minHeight: height, display: "flex", alignItems: "center" }}>
            <output>{words}</output>
            {at && !expired && (
              <Button id={"restore-" + id} ref={restore} onKeyDown={stopRepeat} onClick={back}>Undo</Button>
            )}
          </div>
        );
      }
      const id = item._id;
      function take(row?: Element | null, keyboard = true) {
        const height = row?.getBoundingClientRect().height ?? 0;
        run(async () => {
          report("");
          if (keyboard) focus.current = id;
          set(current => [...current, { id, index, height, group }]);
          try {
            const at = await client.archive(uid, resource, id, false);
            set(current => current.map(slot => slot.id === id ? { ...slot, at } : slot));
          } catch (error) {
            set(current => current.filter(slot => slot.id !== id));
            report(id);
            throw error;
          }
        });
      }
      return <Fragment key={id}>{render(item, <>
        {failed === id && <span role="alert">Couldn’t remove this item.</span>}
        {!line && <Button className="remove" onKeyDown={stopRepeat} onClick={event => {
          if (repeated(event)) return;
          take(event.currentTarget.closest('.row,[data-slot="card"]'), !event.detail);
        }}>Remove</Button>}
      </>, take)}</Fragment>;
    });
  }
  return draw;
}

function stopRepeat(event: React.KeyboardEvent) {
  if (event.key === "Enter" && event.repeat) event.preventDefault();
}
