import { type ReactNode, type Ref, useRef, useState } from "react";
import { Help, HelpLines, useHelpGate } from "@/components/coach-crisis/Help";
import { TooLong } from "./TooLong";

/**
 * Stands around any form or field that cuts, refuses or sends. Help comes first, and nothing is sent while it stands there.
 * It reads the words on every change and when they come back from a draft. The fields have no maxLength:
 * the browser would cut the end of a paste before anybody reads it. `doneWhen` are other words of the same form, `hold` waits for a limit that stands elsewhere.
 */
export function HelpFirst({ goal, doneWhen: more = "", limits = [], hold = false, as: Box = "section", className, children }: {
  goal: string; doneWhen?: string; limits?: (number | undefined)[]; hold?: boolean; as?: "section" | "div"; className?: string; children: ReactNode;
}) {
  const gate = useHelpGate();
  const box = useRef<HTMLElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [closed, close] = useState(false);
  const [typing, setTyping] = useState(true);
  const warning = goal || more ? gate.read(more, [goal], goal) : null;
  const long = hold || [goal, more].some((text, i) => text.length > (limits[i] ?? Number.POSITIVE_INFINITY));
  return (
    <Box
      ref={box as Ref<HTMLDivElement>}
      data-help-first=""
      className={className}
      onInput={(event) => {
        returnTo.current = event.target as HTMLElement;
        gate.reset();
        close(false);
        setTyping(true);
      }}
      onSubmitCapture={(event) => {
        if (!warning && !long) return;
        event.preventDefault();
        event.stopPropagation();
        close(false);
        setTyping(false);
      }}
    >
      {warning && !closed && <Help typing={typing} hint={warning.hint} close={() => {
        gate.close(warning);
        close(true);
        (returnTo.current ?? box.current?.querySelector<HTMLElement>("textarea, input"))?.focus();
      }} />}
      {warning && closed && <HelpLines />}
      {limits[0] && <TooLong text={goal} limit={limits[0]} />}
      {limits[1] && <TooLong text={more} limit={limits[1]} />}
      {children}
    </Box>
  );
}
