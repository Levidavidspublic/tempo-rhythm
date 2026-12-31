import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const writing = 'textarea, input:not([type]), input:is([type=text],[type=search],[type=email],[type=tel],[type=url],[type=password],[type=number]), [contenteditable=true], [contenteditable=plaintext-only]';

const controls = 'a[href], button, input:not([type=hidden]), select, textarea, summary, label, [role=button], [role=option], [role=combobox], [role=listbox], [contenteditable=true], [contenteditable=plaintext-only]';
const helpText = '[role=alert], .coach-contacts, .writing-phones';
const sentences = '.coach-contacts p, .writing-phones > p, [role=alert] p, p[role=alert]';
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

// Close belongs to the field somebody wrote in last, and only while its words
// stand. A visit to another field, a changed word or a new account ends it.
let closedFor: Place | undefined;
let closedText = new WeakMap<HTMLElement, string>();
function closeFor(field?: HTMLElement) {
  closedFor = field && new WeakRef(field);
  if (field) closedText.set(field, meantWriting(field));
}
export function dismissWriting(warned: readonly (string | undefined)[]) {
  const holds = (field: HTMLElement) => {
    const text = words(field).trim();
    // A warning can be about a title or several lines. It closes a field only
    // when that field holds the words itself.
    return !!text && warned.some(w => w && (w.trim() === text || w.split("\n").some(line => line.trim() === text)));
  };
  let field = alive(visited);
  if (!field || !holds(field)) {
    // After a reload the words can stand in a field nobody has visited yet.
    // With the same words in two fields, nothing tells which one is meant.
    const draft = warned[0]?.trim();
    const same = draft ? Array.from(document.querySelectorAll<HTMLElement>(writing)).filter(el => words(el).trim() === draft) : [];
    field = same.length === 1 ? same[0] : undefined;
  }
  closeFor(field);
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

// Where words of danger stand that nobody has closed. The numbers stay there
// when the field is left, for example for a button that cannot be pressed.
// `asked`: the server said so, or a box that is already gone.
let alarm: { place: Place; asked?: boolean } | undefined;
const alarmed = () => alive(alarm?.place);
const worrying = (field: HTMLElement) =>
  !!meantWriting(field).trim() && !isClosed(field) && (waiting || urgent(field));
function stands() {
  const place = alarmed();
  if (!place) alarm = undefined;
  return !!place && (!!alarm?.asked || worrying(place));
}
/** Help is needed although no field says so. It ends with Close, or when this part of the page goes. */
export function needHelp() {
  const active = document.activeElement;
  // The frame of the page can outlive a person. What stands in it does not.
  const main = document.querySelector("main");
  const place = alive(visited) ??
    (active instanceof HTMLElement && active !== document.body && active !== main ? active : main?.firstElementChild);
  if (!(place instanceof HTMLElement)) return;
  alarm = { place: new WeakRef(place), asked: true };
  document.dispatchEvent(new Event("tempo:help-needed"));
}
function visit(field: HTMLElement) {
  if (closedFor && closedFor.deref() !== field) closedFor = undefined;
  if (visited?.deref() !== field) visited = new WeakRef(field);
}
function isClosed(field: HTMLElement) {
  if (closedFor?.deref() !== field) return false;
  if (closedText.get(field) !== meantWriting(field)) closedFor = undefined;
  return !!closedFor;
}

// Screens that can warn hand over their reading of the words. Pages without
// it load the word lists with the first visit to a field.
let judge: ((text: string) => unknown) | undefined;
let judged = new WeakMap<HTMLElement, { text: string; urgent: boolean }>();
// Until the lists are there nobody knows what the words mean. The numbers then
// stay beside every field that holds some, also when it is left.
let waiting = false;
let unread = new Set<Place>();
export function awaitWords() {
  waiting = !judge;
}
export function judgeWriting(read: (text: string) => unknown) {
  judge = read;
  if (!waiting) return;
  waiting = false;
  if (!alarm?.asked) alarm = undefined;
  for (const place of unread) {
    const field = alive(place);
    if (field && !alarm && worrying(field)) alarm = { place };
  }
  unread.clear();
  document.dispatchEvent(new Event("tempo:help-needed"));
}
/** Keeps the numbers for a field that is being left, or marks it to be read as soon as that is possible. */
function watch(field?: HTMLElement) {
  if (!field || alarm?.asked || !worrying(field)) return;
  if (waiting && ![...unread].some(place => place.deref() === field)) unread.add(new WeakRef(field));
  if (alarmed() !== field) alarm = { place: new WeakRef(field) };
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
  visited = closedFor = alarm = undefined;
  closedText = new WeakMap();
  cutText = new WeakMap();
  judged = new WeakMap();
  unread = new Set();
}
const words = (field: HTMLElement) =>
  field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : field.textContent ?? "";

type Box = { left: number; top: number; right: number; bottom: number };
const overlap = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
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

/** The place that hides the least of the help, then of its buttons, and its numbers last of all. */
function leastHelp(spots: { left: number; top: number }[], help: Box[], buttons: Box[], phones: Box[], width: number, height: number) {
  const hidden = (spot: { left: number; top: number }, boxes: Box[]) => boxes.reduce((sum, box) => {
    const part = cut(box, { ...spot, right: spot.left + width, bottom: spot.top + height });
    return sum + Math.max(0, part.right - part.left) * Math.max(0, part.bottom - part.top);
  }, 0);
  const cost = (spot: { left: number; top: number }) => hidden(spot, phones) * 1e10 + hidden(spot, buttons) * 1e5 + hidden(spot, help);
  return spots.reduce((best, spot) => cost(spot) < cost(best) ? spot : best);
}

function scroller(field: HTMLElement) {
  for (let el = field.parentElement; el && el !== document.body; el = el.parentElement)
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  return document.body;
}

// Keep the links inside the active focus trap. A manual popover escapes
// transformed sheets and clipping without making the editor inert.
export function WritingContacts() {
  const [field, setField] = useState<HTMLElement | null>(null);
  const [needed, show] = useState(false);
  const [closable, setClosable] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  // The card and view in which its numbers already stood in sight. It outlives
  // the field: a press on Close moves the focus and must not move the card.
  const met = useRef<{ sentence: Element; view: string }>(undefined);
  useLayoutEffect(() => {
    const follow = () => {
      const active = document.activeElement;
      if (bar.current?.contains(active)) return;
      // A window over the field takes its place. Otherwise the numbers stay with words of danger.
      const over = active?.closest('dialog, [role="dialog"], [role="alertdialog"]');
      const rest = () => {
        const place = stands() ? alarmed() : undefined;
        return place && (!over || over.contains(place)) ? place : null;
      };
      watch(alive(visited));
      if (!(active instanceof HTMLElement) || active.matches(":disabled, [readonly]")) {
        setField(rest());
        return;
      }
      if (active.matches(writing)) visit(active);
      const dialog = active.closest('dialog, [role="dialog"], [role="alertdialog"]');
      // Coach replaces its composer after a paste. A standalone help dialog
      // already owns the links and has no writing field to protect.
      const phone = active.matches('[role="alert"] a[href="tel:101"], [role="alert"] a[href="tel:1201"]');
      setField(active.matches(writing) || (phone && (!dialog || dialog.querySelector(writing))) ? active : rest());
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
  const host = field?.closest('dialog, [role="dialog"], [role="alertdialog"]') ?? field?.ownerDocument.body;
  useLayoutEffect(() => {
    const node = bar.current;
    if (!field || !node || !host) return;
    const viewport = window.visualViewport;
    const editor = field.matches(writing);
    let padded: HTMLElement | undefined;
    // Whether words of danger stood here during this visit to the field.
    let warnedHere = false;
    // Leaving and coming back at once keeps this field, but is a new visit.
    const again = () => {
      warnedHere = false;
      fit();
    };
    const release = () => {
      padded?.style.removeProperty("padding-bottom");
      padded = undefined;
    };
    const hide = () => {
      release();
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
      if (!field.isConnected) return setField(null);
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
      const sentence = full.find(p => p.closest("[data-writing-help]"));
      const now = [view.top, view.bottom, view.right].join();
      if (sentence && usable(sentence)) met.current = { sentence, view: now };
      node.style.visibility = "";
      // After a warning, stay only while its words stand and nobody closed it.
      let over = false;
      if (editor) {
        // What the box did not keep of a paste counts too.
        const text = meantWriting(field);
        const gone = isClosed(field);
        const warned = !!document.querySelector("[data-writing-help]");
        const danger = !!text.trim() && urgent(field);
        watch(field);
        if (text.trim() && (warned || gone || danger)) warnedHere = true;
        const asked = alarm?.asked && alarmed() === field;
        over = !warned && !asked && (gone || (warnedHere && !text.trim()));
        // Words that were changed since end the alarm of a field nobody is in.
        if (field !== document.activeElement && !node.contains(document.activeElement) && !stands()) return setField(null);
        // A field that waits to be read can be closed once somebody has left it.
        const left = waiting && field !== document.activeElement;
        setClosable(!warned && !gone && (danger || !!asked || left));
      } else setClosable(alarmed() === field);
      if (over || (available && !node.contains(document.activeElement))) return hide();
      show(true);
      node.hidden = false;
      if (node.showPopover && !node.matches(":popover-open")) node.showPopover();
      const { width, height } = node.getBoundingClientRect();
      const box = field.getBoundingClientRect();
      const root = host === document.body ? document : host;
      const help = seen(root, helpText, view, node);
      const taken = [...seen(root, controls, view, node), ...help];
      let place: { left: number; top: number } | undefined =
        freePlace([...taken, ...seen(root, readingText, view, node)], view, box, width, height) ??
        freePlace(taken, view, box, width, height);
      if (!place) {
        // Nothing is free. Take the end of the scrolling pane and give the pane
        // the same room, so that every control can scroll clear of the links.
        const pane = scroller(field);
        const part = pane === document.body ? view : cut(pane.getBoundingClientRect(), view);
        if (padded !== pane) {
          release();
          pane.style.paddingBottom = parseFloat(getComputedStyle(pane).paddingBottom) + height + 4 + "px";
          padded = pane;
        }
        const at = Math.max(view.left, Math.min(box.right, part.right) - width);
        const spots = [part.bottom - height, part.top, view.top].map(y => ({
          left: at, top: Math.max(view.top, Math.min(y, view.bottom - height)),
        }));
        const onHelp = (spot: { left: number; top: number }) => help.some(b => overlap(b, {
          ...spot, right: spot.left + width, bottom: spot.top + height,
        }));
        place = spots.find(spot => !onHelp(spot));
        if (!place) {
          // The card fills the view. Show its own numbers instead, once for this
          // view, so that nobody who scrolls on in the card is pulled back.
          if (sentence && (met.current?.sentence !== sentence || met.current.view !== now) && !node.contains(document.activeElement)) {
            met.current = { sentence, view: now };
            const pane = scroller(sentence);
            (pane === document.body ? document.scrollingElement ?? pane : pane).scrollTop += sentence.getBoundingClientRect().top - view.top - 4;
            node.style.visibility = "hidden";
            const shown = usable(sentence);
            node.style.visibility = "";
            if (shown) return hide();
          }
          const phones = seen(root, '[role=alert] a[href^="tel:"], .coach-contacts a[href^="tel:"]', view, node);
          const buttons = seen(root, "button, [role=button]", view, node);
          const edges = [view.top, view.bottom - height, ...[...phones, ...buttons].flatMap(b => [b.bottom + 1, b.top - height - 1])]
            .filter(y => y >= view.top && y + height <= view.bottom);
          place = leastHelp([...spots, ...edges.flatMap(y => [{ left: at, top: y }, { left: view.left, top: y }, { left: view.right - width, top: y }])],
            seen(root, helpText, view, node), buttons, phones, width, height);
        }
      }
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
      release();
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
    if (!field) return;
    alarm = undefined;
    if (field.matches(writing)) closeFor(field);
    field.focus();
    document.dispatchEvent(new Event("tempo:help-closed"));
    if (document.activeElement !== field) setField(null);
  };
  return createPortal(
    <div ref={bar} popover="manual" data-writing-contacts="" dir="ltr" lang="en"
      style={{ position: "fixed", inset: "auto", width: "max-content", whiteSpace: "nowrap", margin: 0, padding: 2, zIndex: 1000,
        background: "Canvas", color: "CanvasText", border: "1px solid", borderRadius: 8, pointerEvents: "auto" }}>
      {needed && ["101", "1201"].map((number, i) => <a key={number} href={"tel:" + number}
        aria-label={number + (i ? " emotional support in Israel" : " emergency in Israel")}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44,
          minWidth: 60, whiteSpace: "nowrap", fontSize: "1.25rem", color: "LinkText", textDecoration: "underline" }}>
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
