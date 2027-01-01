import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const writing = 'textarea, input:not([type]), input:is([type=text],[type=search],[type=email],[type=tel],[type=url],[type=password],[type=number]), [contenteditable=true], [contenteditable=plaintext-only]';

const controls = 'a[href], button, input:not([type=hidden]), select, textarea, summary, label, [role=button], [role=option], [role=combobox], [role=listbox], [contenteditable=true], [contenteditable=plaintext-only]';
const helpText = '[role=alert], .coach-contacts, .writing-phones, p:has(> a[href="tel:1201"]), p:has(> a[href="tel:1201"]) + p';
const sentences = '.coach-contacts p, .writing-phones > p, [role=alert] p, p[role=alert]';
const windows = 'dialog, [role="dialog"], [role="alertdialog"]';
const readingText = 'h1, h2, h3, p, small, output, legend';

// Nothing here holds a field that has gone, or what stood in it: fields are
// weak references, and words lie beside their field. Another person on this
// device starts with nothing (forgetWriting).
type Place = WeakRef<HTMLElement>;
const alive = (place?: Place) => {
  const element = place?.deref();
  return element?.isConnected ? element : undefined;
};
let visited: Place | undefined;

// Close belongs to one field, and holds while its words stand. A changed word or a new account ends it.
let closedText = new WeakMap<HTMLElement, string>();
function closeFor(field: HTMLElement) {
  closedText.set(field, meantWriting(field));
  if (alive(asked) === field) asked = undefined;
}
export function dismissWriting(warned: readonly (string | undefined)[]) {
  // Drawn on the server there is no field yet.
  if (typeof document === "undefined") return;
  const holds = (field: HTMLElement) => {
    const text = words(field).trim();
    // A warning can be about a title or several lines. It closes a field only
    // when that field holds the words itself.
    return !!text && warned.some(w => w && (w.trim() === text || w.split("\n").some(line => line.trim() === text)));
  };
  let field = alive(visited);
  if (!field || !holds(field) || !urgent(field)) {
    // After a reload the words can stand in a field nobody has visited yet, and a warning can be about the field before.
    // With the same words in two fields, nothing tells which one is meant.
    for (const draft of warned.map(w => w?.trim()).filter(Boolean)) {
      const same = Array.from(document.querySelectorAll<HTMLElement>(writing)).filter(el => words(el).trim() === draft);
      if (same.length === 1 && urgent(same[0])) field = same[0];
    }
  }
  if (field && holds(field)) closeFor(field);
  document.dispatchEvent(new Event("tempo:help-closed"));
}

// What somebody meant to write in a box that a limit has cut. It counts while
// the box still holds what the limit left, and lives only as long as the box.
let cutText = new WeakMap<HTMLElement, { left: string; meant: string }>();
export function meantWriting(field: HTMLElement, meant?: string, left = words(field)) {
  if (meant !== undefined) {
    cutText.set(field, { left, meant });
    // After the browser has put in what fits.
    setTimeout(() => document.dispatchEvent(new Event("tempo:help-needed")));
  }
  const known = cutText.get(field);
  return known && known.left === words(field) ? known.meant : words(field);
}

// Fields with words of danger that nobody has closed, the last one at the end. Each keeps the numbers when it is
// left, for example for a button that cannot be pressed.
let pending: Place[] = [];
// The server said so, or a box that is already gone.
let asked: Place | undefined;
const worrying = (field: HTMLElement) =>
  !!meantWriting(field).trim() && !isClosed(field) && (waiting || urgent(field));
/** The next place that needs the numbers. A window over the page takes the place of what stands behind it. */
function nextPlace(skip?: HTMLElement) {
  const over = document.activeElement?.closest(windows);
  pending = pending.filter(place => { const field = alive(place); return !!field && worrying(field); });
  return [asked, ...pending.toReversed()].map(alive)
    .find(place => place && place !== skip && (!over || over.contains(place))) ?? null;
}
/** Help is needed although no field says so. It ends with Close, or when this part of the page goes. */
export function needHelp() {
  const active = document.activeElement;
  // The frame of the page can outlive a person. What stands in it does not.
  const main = document.querySelector("main");
  const place = alive(visited) ??
    (active instanceof HTMLElement && active !== document.body && active !== main ? active : main?.firstElementChild);
  if (!(place instanceof HTMLElement)) return;
  asked = new WeakRef(place);
  document.dispatchEvent(new Event("tempo:help-needed"));
}
function isClosed(field: HTMLElement) {
  if (!closedText.has(field)) return false;
  if (closedText.get(field) !== meantWriting(field)) closedText.delete(field);
  return closedText.has(field);
}

// Screens that can warn hand over their reading of the words. Pages without
// it load the word lists with the first visit to a field.
let judge: ((text: string) => unknown) | undefined;
let judged = new WeakMap<HTMLElement, { text: string; urgent: boolean }>();
// Until the lists are there nobody knows what the words mean. The numbers then
// stay beside every field that holds some, also when it is left.
let waiting = false;
export function awaitWords() {
  waiting = !judge;
}
export function judgeWriting(read: (text: string) => unknown) {
  judge = read;
  if (!waiting) return;
  waiting = false;
  document.dispatchEvent(new Event("tempo:help-needed"));
}
/** Keeps the numbers for a field that is being left, also when it has to be read later. */
function watch(field?: HTMLElement) {
  if (field && worrying(field) && !pending.some(place => place.deref() === field)) pending.push(new WeakRef(field));
}
/** Words that stand in a field before anybody touches it, like a draft that came back. */
export function watchWriting(field: HTMLElement) {
  if (!field.isConnected) return;
  watch(field);
  document.dispatchEvent(new Event("tempo:help-needed"));
}
function urgent(field: HTMLElement) {
  if (!judge) return false;
  const text = meantWriting(field);
  const known = judged.get(field);
  if (known?.text === text) return known.urgent;
  const now = !!judge(text);
  judged.set(field, { text, urgent: now });
  return now;
}
/** Another person can be next on this device. Nothing of the last one stays. */
function forgetWriting() {
  visited = asked = undefined;
  pending = [];
  closedText = new WeakMap();
  cutText = new WeakMap();
  judged = new WeakMap();
}
const words = (field: HTMLElement) =>
  /^(?:input|textarea)$/i.test(field.tagName) ? (field as HTMLInputElement).value : field.textContent ?? "";

type Box = { left: number; top: number; right: number; bottom: number };
const cut = (a: Box, b: Box): Box => ({
  left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
});

/** The parts of matching elements that can be seen, without what a scrolling pane hides. */
function seen(root: ParentNode, selector: string, view: Box, skip: Element) {
  const clips = new Map<Element, Box>([[document.documentElement, view], [document.body, view]]);
  const clip = (el: Element | null): Box => {
    if (!el) return view;
    const known = clips.get(el);
    if (known) return known;
    const style = getComputedStyle(el);
    // A fixed layer is not cut by the panes around it.
    const outer = style.position === "fixed" ? view : clip(el.parentElement);
    const box = style.overflowX === "visible" && style.overflowY === "visible" ? outer : cut(outer, el.getBoundingClientRect());
    clips.set(el, box);
    return box;
  };
  const boxes: Box[] = [];
  for (const el of Array.from(root.querySelectorAll(selector))) {
    if (skip.contains(el)) continue;
    const box = cut(el.getBoundingClientRect(), view);
    if (box.right - box.left < 2 || box.bottom - box.top < 2) continue;
    const part = cut(box, getComputedStyle(el).position === "fixed" ? view : clip(el.parentElement));
    if (part.right > part.left && part.bottom > part.top) boxes.push(part);
  }
  return boxes;
}

/** The free place nearest to the field, or nothing on a crowded screen. */
function freePlace(taken: Box[], view: Box, field: Box, width: number, height: number) {
  let best: { left: number; top: number; far: number } | undefined;
  const tops = [view.top, view.bottom - height, ...taken.flatMap(b => [b.bottom + 1, b.top - height - 1])];
  for (const top of tops) {
    if (top < view.top || top + height > view.bottom) continue;
    const row = taken.filter(b => b.top < top + height && b.bottom > top).sort((a, b) => a.left - b.left);
    let start = view.left;
    for (const next of [...row, { left: view.right, right: view.right }]) {
      if (next.left - start >= width) {
        const left = Math.max(start, Math.min(field.right - width, next.left - width));
        const far = Math.max(0, field.top - top - height, top - field.bottom) + Math.abs(field.right - width - left) / 10;
        if (!best || far < best.far) best = { left, top, far };
      }
      start = Math.max(start, next.right);
    }
  }
  return best;
}

type Row = { view: string; end: number; reading: boolean; frames: Map<HTMLElement, () => void> };
/** Changes the look of one element, and tells how to take that back. */
function dress(el: HTMLElement, look: Record<string, string>) {
  const before = Object.keys(look).map(name => [name, el.style.getPropertyValue(name)] as const);
  for (const [name, value] of Object.entries(look)) el.style.setProperty(name, value);
  return () => { for (const [name, value] of before) if (value) el.style.setProperty(name, value); else el.style.removeProperty(name); };
}
/** Lets a page or window end above the row. Everything in it then scrolls clear of the links. */
function shorten(el: HTMLElement, view: Box, end: number, window: boolean) {
  if (el === document.body) {
    // The page scrolls as a whole. Until the row goes, its body scrolls instead.
    const page = document.scrollingElement ?? document.documentElement;
    const at = page.scrollTop;
    const top = el.getBoundingClientRect().top + at;
    // The keyboard can push the visible part down. The page then starts there, with its words where they were.
    const down = Math.max(0, view.top - top);
    const margin = parseFloat(getComputedStyle(el).marginTop) + down + "px";
    const html = dress(document.documentElement, { overflow: "hidden" });
    const body = dress(el, { "box-sizing": "border-box", height: Math.max(0, end - top - down) + "px", "min-height": "0",
      "max-height": "none", "margin-bottom": "0", "overflow-y": "auto", ...(down ? { "margin-top": margin } : {}) });
    el.scrollTop = at + down;
    return () => {
      const now = el.scrollTop;
      body();
      html();
      page.scrollTop = now - down;
    };
  }
  const fixed = getComputedStyle(el).position === "fixed";
  if (window && fixed) return dress(el, { top: view.top + "px", bottom: "auto", "margin-block": "0",
    translate: "var(--tw-translate-x, 0) 0", "max-height": Math.max(0, end - view.top) + "px" });
  const box = el.getBoundingClientRect();
  if (!fixed) return dress(el, { "max-height": Math.max(0, end - box.top) + "px" });
  const down = Math.max(0, view.top - box.top);
  const room = Math.max(0, end - box.top - down) + "px";
  // Something that lies over the page.
  const atEnd = el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop < 2;
  const undo = dress(el, { ...(down ? { top: view.top + "px" } : {}), bottom: "auto", "box-sizing": "border-box", height: room, "max-height": room,
    ...(getComputedStyle(el).overflowY === "visible" ? { "overflow-y": "auto" } : {}) });
  if (atEnd) el.scrollTop = el.scrollHeight;
  else if (down) el.scrollTop += down;
  return undo;
}
/** What lies over the page and reaches into the row, around the help and the field. */
function layers(field: HTMLElement, end: number) {
  const found = new Set<HTMLElement>();
  for (const start of [field, ...Array.from(document.querySelectorAll<HTMLElement>(helpText))])
    for (let el: HTMLElement | null = start; el && el !== document.body; el = el.parentElement)
      if (!el.matches("[data-writing-contacts]") && getComputedStyle(el).position === "fixed" && el.getBoundingClientRect().bottom > end) found.add(el);
  return found;
}
/** Remembers how far the help and the field are scrolled. Returns what puts that back after the row has changed. */
function keepPlace(field: HTMLElement, card: Element, old: Row) {
  const panes = new Map<Element, number>();
  for (const start of [card, field]) for (let el: Element | null = start; el; el = el.parentElement) panes.set(el, el.scrollTop);
  const top = card.getBoundingClientRect().top;
  return (next?: Row) => {
    // A page that scrolls as a whole again has taken its place along.
    if (!next && old.frames.has(document.body)) return;
    for (const [el, at] of panes) if (el.scrollTop !== at) el.scrollTop = at;
    // A page that starts at another height now is scrolled as much further.
    const pane = next?.frames.has(document.body) && [...next.frames.keys()].findLast(el => el.contains(card));
    if (pane) pane.scrollTop += card.getBoundingClientRect().top - top;
  };
}
/** Gives the page or window back the room it had. */
function release(row: { current?: Row }) {
  for (const undo of row.current?.frames.values() ?? []) undo();
  row.current = undefined;
}

// Keep the links inside the active focus trap. A manual popover escapes
// transformed sheets and clipping without making the editor inert.
export function WritingContacts() {
  const [field, setField] = useState<HTMLElement | null>(null);
  const [needed, show] = useState(false);
  const [closable, setClosable] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  // Whose numbers they are. Close can be for a field that somebody left before this one.
  const target = useRef<WeakRef<HTMLElement>>(undefined);
  // The page or window that makes room for a row of its own. It outlives the field: a press on Close moves the
  // focus and must not move the card.
  const row = useRef<Row>(undefined);
  useLayoutEffect(() => {
    const follow = () => {
      const active = document.activeElement;
      if (bar.current?.contains(active)) return;
      watch(alive(visited));
      if (!(active instanceof HTMLElement) || active.matches(":disabled, [readonly]")) {
        setField(nextPlace());
        return;
      }
      if (active.matches(writing) && visited?.deref() !== active) visited = new WeakRef(active);
      const dialog = active.closest(windows);
      // Coach replaces its composer after a paste. A standalone help dialog
      // already owns the links and has no writing field to protect.
      const phone = active.matches('[role="alert"] a[href="tel:101"], [role="alert"] a[href="tel:1201"]');
      setField(active.matches(writing) || (phone && (!dialog || dialog.querySelector(writing))) ? active : nextPlace());
    };
    const afterBlur = () => queueMicrotask(follow);
    follow();
    document.addEventListener("focusin", follow);
    document.addEventListener("focusout", afterBlur);
    document.addEventListener("tempo:help-needed", follow);
    document.addEventListener("tempo:help-asked", needHelp);
    const leave = () => {
      forgetWriting();
      setField(null);
      follow();
    };
    document.addEventListener("tempo:person-changed", leave);
    return () => {
      document.removeEventListener("tempo:person-changed", leave);
      document.removeEventListener("tempo:help-asked", needHelp);
      forgetWriting();
      document.removeEventListener("tempo:help-needed", follow);
      document.removeEventListener("focusin", follow);
      document.removeEventListener("focusout", afterBlur);
    };
  }, []);
  const host = field?.closest<HTMLElement>(windows) ?? field?.ownerDocument.body;
  useLayoutEffect(() => {
    const node = bar.current;
    if (!field || !node || !host) return release(row);
    const viewport = window.visualViewport;
    const editor = field.matches(writing);
    // Whether words of danger stood here during this visit to the field.
    let warnedHere = false;
    // Leaving and coming back at once keeps this field, but is a new visit.
    const again = () => {
      warnedHere = false;
      fit();
    };
    const hide = () => {
      release(row);
      show(false);
      node.hidePopover?.();
      node.hidden = true;
    };
    let frame = 0;
    const nextFrame = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    const fit = () => {
      if (!field.isConnected) return setField(nextPlace());
      // A sheet that slides in brings its own numbers into view without an event.
      if (host.getAnimations().some(move => move.playState === "running")) nextFrame();
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const view = { left, top, right: left + (viewport?.width ?? innerWidth), bottom: top + (viewport?.height ?? innerHeight) };
      // Leave the full sentence in charge when both of its targets are usable.
      const visible = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        // Its own size: a sheet grows a little while it opens.
        return el.offsetWidth >= 44 && el.offsetHeight >= 44 && r.left >= view.left && r.right <= view.right &&
          r.top >= view.top && r.bottom <= view.bottom && [2, r.width / 2, r.width - 2].every(x =>
            [2, r.height / 2, r.height - 2].every(y =>
              el.contains(document.elementFromPoint(r.left + x, r.top + y))));
      };
      // These links must not count as something that covers the sentence.
      node.style.visibility = "hidden";
      const full = Array.from(host.querySelectorAll<HTMLElement>(sentences)).filter(p =>
        !node.contains(p) && p.querySelector('a[href="tel:101"]') && p.querySelector('a[href="tel:1201"]'));
      const usable = (p: HTMLElement) => [101, 1201].every(number => visible(p.querySelector<HTMLElement>(`a[href="tel:${number}"]`)!));
      const available = full.some(usable);
      node.style.visibility = "";
      // After a warning, stay only while its words stand and nobody closed it.
      let over = false;
      if (editor) {
        // What the box did not keep of a paste counts too.
        const text = meantWriting(field);
        const gone = isClosed(field);
        const warned = !!document.querySelector("[data-writing-help]");
        const blank = !text.trim();
        const danger = !blank && urgent(field);
        watch(field);
        if (!blank && (warned || gone || danger)) warnedHere = true;
        // A field that waits to be read can be closed once somebody has left it.
        const away = field !== document.activeElement;
        const mine = alive(asked) === field;
        // Words that were changed since end the numbers of a field nobody is in.
        if (away && !node.contains(document.activeElement) && !mine && !worrying(field)) return setField(nextPlace());
        const own = mine || (!gone && (danger || (waiting && away)));
        const done = !mine && (gone || (warnedHere && blank));
        // This field is done with. Another one can still need them.
        const other = done ? nextPlace(field) : null;
        over = !warned && done && !other;
        target.current = new WeakRef(own || !other ? field : other);
        setClosable(!warned && (own || !!other));
      } else {
        target.current = new WeakRef(field);
        setClosable(alive(asked) === field);
      }
      const quiet = available && !node.contains(document.activeElement);
      // Somebody who reads the card above the keyboard keeps the row, also while the card shows the numbers itself.
      // If it came and went, the card would move under the finger. In the app's own frame the card has a place of its
      // own above the keyboard, and keeps its numbers there as long as they fit.
      const main = host === document.body ? field.closest<HTMLElement>(".tf:not(.auth) main") : null;
      const card = (host === document.body ? document : host).querySelector("[data-writing-help]");
      const keyboard = !!viewport && viewport.height * viewport.scale < innerHeight - 1;
      const size = [view.top, view.bottom, view.right].join();
      // The finder and the welcome guide give the card such a place as well. A row below it would leave no room for the field.
      const placed = !!main || !!card?.closest("[data-help-sheet]");
      const reading = !!card && !placed && (keyboard || row.current?.view.startsWith(size + ",") === true);
      // The cover takes the page away while somebody comes back. Its own numbers stand there, and the page measures again.
      if (!node.isConnected) return;
      if (over || (quiet && !reading)) {
        const keep = row.current && card && !over ? keepPlace(field, card, row.current) : undefined;
        hide();
        return keep?.();
      }
      show(true);
      node.hidden = false;
      if (node.showPopover && !node.matches(":popover-open")) node.showPopover();
      // The links come with the next drawing, and call again.
      if (reading && !node.querySelector("a")) return;
      if (quiet) node.style.visibility = "hidden";
      const { width, height } = node.getBoundingClientRect();
      const box = field.getBoundingClientRect();
      const now = [size, Math.round(height)].join();
      const before = row.current;
      let keep: ReturnType<typeof keepPlace> | undefined;
      if (before && (before.view !== now || ![...before.frames.keys()].some(el => el.contains(field)))) {
        if (card) keep = keepPlace(field, card, before);
        release(row);
      }
      const root = host === document.body ? document : host;
      let place: { left: number; top: number } | undefined;
      if (!row.current) {
        const help = seen(root, helpText, view, node);
        const taken = [...seen(root, controls, view, node), ...help];
        // An ordinary conversation can scroll under a stationary link. Reserve its reading area as well.
        if (!card && field.closest("[data-reading-chat]"))
          taken.push(...seen(root, "[data-reading-chat] .coach-scroll", view, node));
        if (!reading) place = freePlace([...taken, ...seen(root, readingText, view, node)], view, box, width, height) ??
          freePlace(taken, view, box, width, height);
        if (!place) {
          // Nothing is free. The page or window ends above the links.
          const frame = main ?? host;
          const lies = frame === document.body || getComputedStyle(frame).position === "fixed";
          const end = (lies ? view.bottom : Math.min(view.bottom, frame.getBoundingClientRect().bottom)) - height - 1;
          row.current = { view: now, end, reading, frames: new Map([[frame, shorten(frame, view, end, host !== document.body)]]) };
        }
      }
      if (row.current?.frames.has(document.body)) for (const el of layers(field, row.current.end))
        if (!row.current.frames.has(el)) row.current.frames.set(el, shorten(el, view, row.current.end, false));
      if (row.current !== before) keep?.(row.current);
      if (row.current && row.current !== before) {
        // Somebody who reads on in the card is not pulled back to the field. It only comes out from under the row.
        const at = field.getBoundingClientRect();
        if (!(before?.reading && reading) && field === document.activeElement && at.top >= view.top && at.top < view.bottom && at.bottom > row.current.end)
          field.scrollIntoView({ block: "nearest" });
      }
      place ??= {
        left: Math.max(view.left, Math.min(box.right, view.right) - width),
        top: row.current!.end + 1,
      };
      node.style.left = place.left + "px";
      node.style.top = place.top + "px";
    };
    const observer = new MutationObserver(fit);
    observer.observe(document.body, { childList: true, subtree: true });
    // Placing the links can change what is observed. Do it in the next frame.
    const resize = new ResizeObserver(nextFrame);
    resize.observe(field);
    resize.observe(node);
    fit();
    // Clear, dictation and layout changes send no event of their own.
    const timer = setInterval(fit, 250);
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    document.addEventListener("scroll", fit, true);
    document.addEventListener("input", fit);
    field.addEventListener("focus", again);
    document.addEventListener("tempo:help-closed", fit);
    document.addEventListener("tempo:help-needed", fit);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      document.removeEventListener("scroll", fit, true);
      document.removeEventListener("input", fit);
      field.removeEventListener("focus", again);
      document.removeEventListener("tempo:help-closed", fit);
      document.removeEventListener("tempo:help-needed", fit);
    };
  }, [field, host]);
  if (!host) return null;
  const close = () => {
    const place = alive(target.current);
    if (!field || !place) return;
    if (place.matches(writing)) closeFor(place);
    else asked = undefined;
    field.focus();
    document.dispatchEvent(new Event("tempo:help-closed"));
    document.dispatchEvent(new Event("tempo:help-needed"));
  };
  return createPortal(
    <div ref={bar} popover="manual" data-writing-contacts="" dir="ltr" lang="en"
      style={{ position: "fixed", inset: "auto", width: "max-content", whiteSpace: "nowrap", margin: 0, padding: 2, zIndex: 1000,
        background: "Canvas", color: "CanvasText", border: "1px solid", borderRadius: 8, pointerEvents: "auto" }}>
      {needed && ["101", "1201"].map((number, i) => <a key={number} href={"tel:" + number}
        // The field keeps the focus. Without it the row can go before the press has ended, and nobody is called.
        onMouseDown={event => event.preventDefault()}
        aria-label={number + (i ? " emotional support in Israel" : " emergency in Israel")}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44,
          // Large text fills the smallest width. The numbers must never read as one.
          minWidth: 60, marginInlineStart: i ? "0.25em" : undefined, whiteSpace: "nowrap", fontSize: "1.25rem", color: "LinkText", textDecoration: "underline" }}>
        {number}
      </a>)}
      {/* A screen with a warning of its own has its own Close. */}
      {needed && closable && <button type="button" onClick={close}
        style={{ minHeight: 44, minWidth: 60, fontSize: "1rem", color: "inherit", background: "none", border: 0 }}>
        Close
      </button>}
    </div>, host
  );
}
