"use client";

import { currentlyReading, ReadAloudButton, stopSpeaking } from "@/components/chat/ReadAloudButton";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CircleHelp } from "lucide-react";
import { useNewLook } from "../look/mark";
import { useLookSlot } from "../look/PersonMenu";
import { GuideBody } from "./GuideBody";
import { GUIDE_TITLE, type GuideName, spokenGuide } from "./text";
import "./help.css";

const HELP_STATE = "tempo-help";

/** Which screens were opened before on this device. Only their names are kept. */
const SEEN = "tempo:how-seen";
function seenBefore(name: string) {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN) ?? "[]") as string[];
    if (all.includes(name)) return true;
    localStorage.setItem(SEEN, JSON.stringify([...all, name]));
  } catch { /* Without a store it stays where it is easy to find. */ }
  return false;
}

export function HelpLink({ name, children }: { name: GuideName; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState<Element | null>(null);
  const link = useRef<HTMLButtonElement>(null);
  const pushed = useRef(false);
  const place = children == null;
  // In the new look it stands in the open on the first visit of a screen. After that it is in the menu behind the person.
  const fresh = useNewLook();
  const slot = useLookSlot("how");
  const [known, setKnown] = useState(false);
  useLayoutEffect(() => setKnown(fresh && place && seenBefore(name)), [fresh, place, name]);
  const inMenu = known ? slot : null;

  useLayoutEffect(() => {
    // These screens hide PageTitle once their own toolbar mounts.
    const selector = name === "coach" ? ".coach-space .coach-head" : ".cal-tools";
    const content = link.current?.closest(".content");
    if (inMenu) return setHost(null);
    if (!place || !content || (name !== "coach" && name !== "calendar")) return;
    const sync = () => setHost(content.querySelector(selector));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(content, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [name, place, inMenu]);

  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      pushed.current = false;
      setOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (currentlyReading() === `help-${name}`) stopSpeaking();
    };
  }, [open, name]);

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
  }

  const trigger = inMenu ? (
    <button type="button" aria-haspopup="dialog" aria-expanded={open} ref={link} className="look-person-item" onClick={show}>
      <CircleHelp aria-hidden="true" size={19} /><span>How this works</span>
    </button>
  ) : (
    <Button variant="link" size="touch" aria-haspopup="dialog" aria-expanded={open} ref={link} type="button" className="help-link" onClick={show}>
      {children ?? "How this works"}
    </Button>
  );

  return (
    <>
      {inMenu ? createPortal(trigger, inMenu) : host ? createPortal(trigger, host) : trigger}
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
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!inMenu) return link.current?.focus({ preventScroll: true });
            // The menu may have closed with the guide. Whoever closes the guide stands on its line again.
            inMenu.closest(".look-person")?.querySelector<HTMLElement>('.look-person-button[aria-expanded="false"]')?.click();
            requestAnimationFrame(() => link.current?.focus({ preventScroll: true }));
          }}
        >
          <SheetHeader className="p-0">
            <SheetTitle>{GUIDE_TITLE[name]}</SheetTitle>
            <Button type="button" variant="outline" size="touch" onClick={hide}>
              Close
            </Button>
          </SheetHeader>
          <ReadAloudButton id={`help-${name}`} text={spokenGuide(name)} />
          <GuideBody name={name} />
        </SheetContent>
      </Sheet>
    </>
  );
}
