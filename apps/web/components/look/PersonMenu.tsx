import { CalendarDays, CircleAlert, Ellipsis, Inbox, LogOut, SlidersHorizontal, UserRound } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { type Screen, screenName } from "../flow/routes";
import { useNewLook } from "./mark";

const useSlotEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;
/** A place in the menu behind the person. A part that lives elsewhere puts itself there with a portal. */
export type Slot = "feeling" | "modes" | "how" | "guide" | "feedback";
/** The menu can come after the part, or be made anew. Then every part looks for its place again. */
const slots = new Set<() => void>();
export function useLookSlot(name: Slot) {
  const on = useNewLook();
  const [slot, set] = useState<Element | null>(null);
  useSlotEffect(() => {
    // A page can be made while it is not in the document yet. Then it waits until the menu can be found.
    const wait = new MutationObserver(() => find());
    function find() {
      const place = on ? document.querySelector(`[data-look-slot="${name}"]`) : null;
      wait.disconnect();
      if (on && !place) wait.observe(document.documentElement, { childList: true, subtree: true });
      set(place);
    }
    find();
    slots.add(find);
    return () => { slots.delete(find); wait.disconnect(); };
  }, [on, name]);
  return slot;
}

/** Everything about the person, two presses away. The panel stays in the page while it is closed, so that the parts
    in it keep their state; closed it can neither be seen nor reached with the keyboard. */
export function PersonMenu({ name, initials, leave, exit, go, more, waiting, counts }: {
  name: string;
  initials: ReactNode;
  leave: string;
  exit: () => void;
  go: (screen: Screen) => void;
  more?: () => void;
  waiting: boolean;
  counts?: Partial<Record<Screen, number>>;
}) {
  const [open, set] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useSlotEffect(() => {
    const tell = () => { for (const find of [...slots]) find(); };
    tell();
    return () => queueMicrotask(tell);
  }, []);
  useSlotEffect(() => {
    if (!open) return;
    // A window opened from inside the menu is above it and has its own way out.
    const inWindow = () => !!document.querySelector("dialog[open], [role=dialog]");
    function key(event: KeyboardEvent) {
      if (event.key !== "Escape" || inWindow()) return;
      event.preventDefault();
      set(false);
      button.current?.focus();
    }
    function away(event: Event) {
      if (event.target instanceof Node && event.target !== document && !wrap.current?.contains(event.target) && !inWindow()) set(false);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [open]);
  const act = (then: () => void) => () => { set(false); then(); };
  const item = (words: string, icon: ReactNode, then: () => void, count?: number, phone?: boolean) => (
    <button type="button" className="look-person-item" data-phone={phone || undefined} onClick={act(then)}
      aria-description={count ? count + " waiting" : undefined}>
      {icon}<span>{words}</span>{!!count && <b aria-hidden="true" dir="ltr">{count > 99 ? "99+" : count}</b>}
    </button>
  );
  return (
    <div ref={wrap} className="look-person" data-open={open}>
      <button ref={button} type="button" className="look-person-button avatar" aria-label="Profile" aria-expanded={open}
        aria-controls="look-person" aria-description={waiting ? "Items waiting in Inbox or Needs your yes" : undefined}
        onClick={() => set(!open)}>
        <span>{initials || <UserRound aria-hidden="true" size={18} />}</span>
        {waiting && <i className="waiting-dot" aria-hidden="true" />}
      </button>
      <nav id="look-person" className="look-person-panel" aria-label="You">
        {item(name.trim() || "Profile", <UserRound aria-hidden="true" size={19} />, () => go("profile"))}
        <div data-look-slot="feeling" />
        <div data-look-slot="modes" />
        <div className="look-person-group">
          {item(screenName("calendar"), <CalendarDays aria-hidden="true" size={19} />, () => go("calendar"), undefined, true)}
          {item(screenName("notifications"), <Inbox aria-hidden="true" size={19} />, () => go("notifications"), counts?.notifications, true)}
          {item(screenName("needsYou"), <CircleAlert aria-hidden="true" size={19} />, () => go("needsYou"), counts?.needsYou, true)}
          {item(screenName("settings"), <SlidersHorizontal aria-hidden="true" size={19} />, () => go("settings"), undefined, true)}
          {more && item("More", <Ellipsis aria-hidden="true" size={19} />, more, undefined, true)}
        </div>
        <div className="look-person-group">
          <div data-look-slot="how" />
          <div data-look-slot="guide" />
          <div data-look-slot="feedback" />
          {item(leave, <LogOut aria-hidden="true" size={19} />, exit)}
        </div>
      </nav>
    </div>
  );
}
