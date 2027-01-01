import { Fragment, type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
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

export function useRemovalRows(resource: "notes" | "tasks" | "flow_items") {
  const { client, uid, run, rows } = useFlow();
  const [slots, set] = useState<Slot[]>([]);
  const [failed, report] = useState("");
  const focus = useRef("");
  const live = rows[resource];

  // A restore from Recently removed also replaces the slot with the live row.
  useEffect(() => {
    set(current => current.filter(slot => !slot.at || !live.some(row => row._id === slot.id)));
  }, [live]);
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
  }, [slots]);

  function draw<T extends { _id: string }>(
    items: T[], render: (item: T, remove: ReactNode) => ReactNode, group = ""
  ) {
    const held = slots.filter(slot => slot.group === group);
    const list = items.filter(item => !held.some(slot => slot.id === item._id));
    const result: (T | Slot)[] = [...list];
    for (const slot of held.slice().sort((a, b) => a.index - b.index)) result.splice(slot.index, 0, slot);
    return result.map((item, index) => {
      if (!("_id" in item)) {
        const { id, at, height, expired } = item;
        return (
          <div key={id} className={resource === "notes" ? "row note-row" : "row"}
            data-task={resource === "tasks" ? id : undefined} style={{ minHeight: height, display: "flex", alignItems: "center" }}>
            <output>{!at ? "Removing…" : expired ? "Removed. Undo expired." : "Removed."}</output>
            {at && !expired && (
              <Button id={"restore-" + id} ref={button => {
                if (button && focus.current === id && !button.matches(":disabled")) {
                  focus.current = "";
                  if (document.activeElement === document.body) button.focus({ preventScroll: true });
                }
              }} onKeyDown={stopRepeat} onClick={event => {
                if (!repeated(event)) run(() => client.archive(uid, resource, id, true, at));
              }}>Undo</Button>
            )}
          </div>
        );
      }
      const id = item._id;
      return <Fragment key={id}>{render(item, <>
        {failed === id && <span role="alert">Couldn’t remove this item.</span>}
        <Button className="remove" onKeyDown={stopRepeat} onClick={event => {
          if (repeated(event)) return;
          const height = event.currentTarget.closest('.row,[data-slot="card"]')?.getBoundingClientRect().height ?? 0;
          const keyboard = !event.detail;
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
        }}>Remove</Button>
      </>)}</Fragment>;
    });
  }
  return draw;
}

function stopRepeat(event: React.KeyboardEvent) {
  if (event.key === "Enter" && event.repeat) event.preventDefault();
}
