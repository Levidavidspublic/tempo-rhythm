import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const writing = 'textarea, input:not([type]), input:is([type=text],[type=search],[type=email],[type=tel],[type=url],[type=password],[type=number]), [contenteditable=true], [contenteditable=plaintext-only]';

const controls = 'a[href], button, input:not([type=hidden]), select, textarea, summary, label, [role=button], [role=option], [role=combobox], [role=listbox], [contenteditable=true], [contenteditable=plaintext-only]';
const helpText = '[role=alert], .coach-contacts, .writing-phones';
const readingText = 'h1, h2, h3, p, small, output, legend';

// Close belongs to the field somebody wrote in last, and only while its words
// stand. A visit to another field, a changed word or a new account ends it.
let visited: HTMLElement | undefined;
let closedFor: { field: HTMLElement; text: string } | undefined;
export function dismissWriting(warned: readonly (string | undefined)[]) {
  const text = visited ? words(visited).trim() : "";
  // A warning can be about a title or several lines. It closes a field only
  // when that field holds the words itself.
  const own = !!text && warned.some(w => w && (w.trim() === text || w.split("\n").some(line => line.trim() === text)));
  closedFor = visited && own ? { field: visited, text: meantWriting(visited) } : undefined;
  document.dispatchEvent(new Event("tempo:help-closed"));
}

// What somebody meant to write in a box that a limit has cut. It counts while
// the box still holds what the limit left, and lives only as long as the box.
const cutText = new WeakMap<HTMLElement, { left: string; meant: string }>();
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
let alarm: { place: HTMLElement; asked?: boolean } | undefined;
function stands() {
  if (!alarm?.place.isConnected) alarm = undefined;
  if (!alarm || alarm.asked) return !!alarm;
  const { place } = alarm;
  return !!words(place).trim() && !isClosed(place) && urgent(meantWriting(place));
}
/** Help is needed although no field says so. It ends with Close, or when this part of the page goes. */
export function needHelp() {
  const active = document.activeElement;
  const place = visited?.isConnected ? visited
    : active instanceof HTMLElement && active !== document.body ? active : document.querySelector("main") ?? undefined;
  if (!place) return;
  alarm = { place, asked: true };
  document.dispatchEvent(new Event("tempo:help-needed"));
}
function visit(field: HTMLElement) {
  if (closedFor && closedFor.field !== field) closedFor = undefined;
  visited = field;
}
function isClosed(field: HTMLElement) {
  if (closedFor?.field === field && closedFor.text !== meantWriting(field)) closedFor = undefined;
  return closedFor?.field === field;
}

// Screens that can warn hand over their reading of the words. Pages without
// it never load the word lists, and keep the links while somebody writes.
let judge: ((text: string) => unknown) | undefined;
let judged = { text: "", urgent: false };
export function judgeWriting(read: (text: string) => unknown) {
  judge = read;
}
function urgent(text: string) {
  if (!judge) return false;
  if (judged.text !== text) judged = { text, urgent: !!judge(text) };
  return judged.urgent;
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
  useLayoutEffect(() => {
    const follow = () => {
      const active = document.activeElement;
      if (bar.current?.contains(active)) return;
      // A window over the field takes its place. Otherwise the numbers stay with words of danger.
      const over = active?.closest('dialog, [role="dialog"], [role="alertdialog"]');
      const rest = () => stands() && (!over || over.contains(alarm!.place)) ? alarm!.place : null;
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
    return () => {
      document.removeEventListener("tempo:help-asked", needHelp);
      visited = closedFor = alarm = undefined;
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
    const fit = () => {
      if (!field.isConnected) return setField(null);
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const view = { left, top, right: left + (viewport?.width ?? innerWidth), bottom: top + (viewport?.height ?? innerHeight) };
      // Leave the full sentence in charge when both of its targets are usable.
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.left >= view.left && r.right <= view.right &&
          r.top >= view.top && r.bottom <= view.bottom && [2, r.width / 2, r.width - 2].every(x =>
            [2, r.height / 2, r.height - 2].every(y =>
              el.contains(document.elementFromPoint(r.left + x, r.top + y))));
      };
      // These links must not count as something that covers the sentence.
      node.style.visibility = "hidden";
      const available = Array.from(host.querySelectorAll('.coach-contacts p, .writing-phones > p, [role=alert] p, p[role=alert]')).some(p => {
        const emergency = p.querySelector('a[href="tel:101"]');
        const support = p.querySelector('a[href="tel:1201"]');
        return emergency && support && visible(emergency) && visible(support);
      });
      node.style.visibility = "";
      // After a warning, stay only while its words stand and nobody closed it.
      let over = false;
      if (editor) {
        const text = words(field);
        const gone = isClosed(field);
        const warned = !!document.querySelector("[data-writing-help]");
        const danger = !!text.trim() && urgent(meantWriting(field));
        if (danger && !gone && !alarm?.asked) alarm = { place: field };
        if (text.trim() && (warned || gone || danger)) warnedHere = true;
        const asked = alarm?.asked && alarm.place === field;
        over = !warned && !asked && (gone || (warnedHere && !text.trim()));
        // Words that were changed since end the alarm of a field nobody is in.
        if (field !== document.activeElement && !node.contains(document.activeElement) && !stands()) return setField(null);
        setClosable(!warned && !gone && (danger || !!asked));
      } else setClosable(alarm?.place === field);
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
        place = spots.find(spot => !help.some(b => overlap(b, {
          ...spot, right: spot.left + width, bottom: spot.top + height,
        }))) ?? spots[0];
      }
      node.style.left = place.left + "px";
      node.style.top = place.top + "px";
    };
    const observer = new MutationObserver(fit);
    observer.observe(document.body, { childList: true, subtree: true });
    const resize = new ResizeObserver(fit);
    resize.observe(field);
    resize.observe(node);
    fit();
    // Clear, dictation and layout changes send no event of their own.
    const timer = setInterval(fit, 250);
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    document.addEventListener("scroll", fit, true);
    document.addEventListener("input", fit);
    document.addEventListener("tempo:help-closed", fit);
    document.addEventListener("tempo:help-needed", fit);
    return () => {
      clearInterval(timer);
      release();
      observer.disconnect();
      resize.disconnect();
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      document.removeEventListener("scroll", fit, true);
      document.removeEventListener("input", fit);
      document.removeEventListener("tempo:help-closed", fit);
      document.removeEventListener("tempo:help-needed", fit);
    };
  }, [field, host]);
  if (!host) return null;
  const close = () => {
    if (!field) return;
    alarm = undefined;
    if (field.matches(writing)) closedFor = { field, text: meantWriting(field) };
    field.focus();
    document.dispatchEvent(new Event("tempo:help-closed"));
    if (document.activeElement !== field) setField(null);
  };
  return createPortal(
    <div ref={bar} popover="manual" data-writing-contacts="" dir="ltr" lang="en"
      style={{ position: "fixed", inset: "auto", margin: 0, padding: 2, zIndex: 1000,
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
