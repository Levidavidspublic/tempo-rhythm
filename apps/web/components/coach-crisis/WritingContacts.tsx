import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const writing = 'textarea, input:not([type]), input:is([type=text],[type=search],[type=email],[type=tel],[type=url],[type=password],[type=number]), [contenteditable=true], [contenteditable=plaintext-only]';

// Keep the links inside the active focus trap. A manual popover escapes
// transformed sheets and clipping without making the editor inert.
export function WritingContacts() {
  const [field, setField] = useState<HTMLElement | null>(null);
  const [needed, show] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const follow = () => {
      const active = document.activeElement;
      if (bar.current?.contains(active)) return;
      if (!(active instanceof HTMLElement) || active.matches(":disabled, [readonly]")) {
        setField(null);
        return;
      }
      const dialog = active.closest('dialog, [role="dialog"], [role="alertdialog"]');
      // Coach replaces its composer after a paste. A standalone help dialog
      // already owns the links and has no writing field to protect.
      const phone = active.matches('[role="alert"] a[href="tel:101"], [role="alert"] a[href="tel:1201"]');
      setField(active.matches(writing) || (phone && (!dialog || dialog.querySelector(writing))) ? active : null);
    };
    const afterBlur = () => queueMicrotask(follow);
    follow();
    document.addEventListener("focusin", follow);
    document.addEventListener("focusout", afterBlur);
    return () => {
      document.removeEventListener("focusin", follow);
      document.removeEventListener("focusout", afterBlur);
    };
  }, []);
  const host = field?.closest('dialog, [role="dialog"], [role="alertdialog"]') ?? field?.ownerDocument.body;
  useLayoutEffect(() => {
    const node = bar.current;
    if (!field || !node || !host) return;
    const viewport = window.visualViewport;
    const fit = () => {
      if (!field.isConnected) return setField(null);
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const width = viewport?.width ?? innerWidth;
      const bottom = top + (viewport?.height ?? innerHeight);
      const box = field.getBoundingClientRect();
      // Leave the full sentence in charge when both of its targets are usable.
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.left >= left && r.right <= left + width &&
          r.top >= top && r.bottom <= bottom && [2, r.width / 2, r.width - 2].every(x =>
            [2, r.height / 2, r.height - 2].every(y =>
              el.contains(document.elementFromPoint(r.left + x, r.top + y))));
      };
      const available = Array.from(host.querySelectorAll('.coach-contacts p, .writing-phones > p, [role=alert] p, p[role=alert]')).some(p => {
        const emergency = p.querySelector('a[href="tel:101"]');
        const support = p.querySelector('a[href="tel:1201"]');
        return emergency && support && visible(emergency) && visible(support);
      });
      if (available && !node.contains(document.activeElement)) {
        show(false);
        node.hidePopover?.();
        node.hidden = true;
        return;
      }
      show(true);
      node.hidden = false;
      if (node.showPopover && !node.matches(":popover-open")) node.showPopover();
      const bounds = node.getBoundingClientRect();
      node.style.left = Math.max(left, Math.min(box.right - bounds.width, left + width - bounds.width)) + "px";
      node.style.top = (box.top - top > bottom - box.bottom ? top : bottom - bounds.height) + "px";
    };
    const observer = new MutationObserver(fit);
    observer.observe(host, { childList: true, subtree: true });
    const resize = new ResizeObserver(fit);
    resize.observe(field);
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    document.addEventListener("scroll", fit, true);
    return () => {
      observer.disconnect();
      resize.disconnect();
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      document.removeEventListener("scroll", fit, true);
    };
  }, [field, host]);
  if (!host) return null;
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
    </div>, host
  );
}
