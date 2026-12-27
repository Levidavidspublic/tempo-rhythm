"use client";

import { ReadAloudButton } from "@/components/chat/ReadAloudButton";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GuideBody } from "./GuideBody";
import { GUIDE_TITLE, type GuideName, spokenGuide } from "./text";
import "./help.css";

const HELP_STATE = "tempo-help";

function headIsHidden(head: Element | null) {
  if (!(head instanceof HTMLElement)) return true;
  const style = getComputedStyle(head);
  if (style.display === "none" || style.visibility === "hidden") return true;
  if (style.clipPath && style.clipPath !== "none") return true;
  return false;
}

/** Coach and Calendar hide the page title. Put the small link on the heading those screens do show. */
function visibleHost() {
  const head = document.querySelector(".tf .content > .page-head");
  if (!headIsHidden(head)) return null;
  return (
    document.querySelector(".coach-space:not([hidden]) .coach-head") ??
    document.querySelector(".tf .cal-tools") ??
    document.querySelector(".tf .content")
  );
}

export function HelpLink({ name, children }: { name: GuideName; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState<Element | null>(null);
  const link = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const pushed = useRef(false);
  const place = children == null;

  useLayoutEffect(() => {
    if (!place) return;
    const sync = () => setHost(visibleHost());
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [place]);

  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      pushed.current = false;
      setOpen(false);
      queueMicrotask(() => link.current?.focus());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  function show() {
    if (!pushed.current) {
      history.pushState({ [HELP_STATE]: name }, "");
      pushed.current = true;
    }
    setOpen(true);
  }

  function hide() {
    setOpen(false);
    if (pushed.current) {
      pushed.current = false;
      history.back();
    }
    queueMicrotask(() => link.current?.focus());
  }

  const trigger = (
    <button ref={link} type="button" className="help-link" onClick={show}>
      {children ?? "How this works"}
    </button>
  );

  return (
    <>
      {host ? createPortal(trigger, host) : trigger}
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) hide();
        }}
      >
        <SheetContent
          side="right"
          className="help-sheet"
          showCloseButton={false}
          aria-labelledby={titleId}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            link.current?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle id={titleId}>{GUIDE_TITLE[name]}</SheetTitle>
          </SheetHeader>
          <ReadAloudButton id={`help-${name}`} text={spokenGuide(name)} />
          <GuideBody name={name} />
          <Button type="button" onClick={hide}>
            Close
          </Button>
        </SheetContent>
      </Sheet>
    </>
  );
}
