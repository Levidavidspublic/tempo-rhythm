import { Help, useHelpGate } from "../../coach-crisis/Help";
import { HelpFirst } from "../../flow/JobTeam";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HelpDoor } from "../../coach-crisis/HelpDoor";
import { reason } from "@/lib/insforge/flow/contract";

export function failure(e: unknown) {
  switch (reason(e)) {
    case "approval": case "session": case "forbidden":
      return "You don’t have access. Check which account is signed in.";
    case "conflict":
      return "Another copy changed. Your words are still here. Check the saved copy below.";
    case "validation":
      return "Check the date and length. Keep the entry under 60,000 characters.";
    default:
      return "We couldn’t reach your journal. Try again when you’re connected.";
  }
}

function TypingHelp({ hint, close }: { hint?: string; close: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    panel.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  return <div ref={panel} className="j-help"><Help typing hint={hint} close={close} /></div>;
}

// Closing the panel permits a private save only. It never grants Coach access.
export function useSafety(fields: Record<string, string>) {
  const gate = useHelpGate();
  const [closed, dismiss] = useState("");
  const [active, writing] = useState("body");
  const values = Object.values(fields);
  const single = values.map(value => gate.read(value));
  const warnings = [...single, gate.read(values.join("\n"))];
  const warning = warnings.find(w => w && !w.hint) ?? warnings.find(Boolean);
  // Bind Close to every flagged field, even when a clear warning takes
  // priority. Ignore a final full stop only for ambiguous wording.
  const names = Object.keys(fields);
  const matches = single.flatMap((w, index) => w
    ? [[names[index], w.hint ? "maybe" : "clear", w.hint ? values[index].replace(/\.$/, "") : values[index]]]
    : []);
  // Keep the shared gate’s exact key for a warning spanning fields.
  const key = !warning ? "" : single.includes(warning) ? JSON.stringify(matches) : warning.key;
  const flagged = !!warning;
  const open = !!warning && closed !== key;
  const location = Object.hasOwn(fields, active) ? active : "body";
  useEffect(() => {
    if (!flagged) dismiss("");
  }, [flagged]);
  function help(field = "body") {
    if (field !== location) return null;
    return open ? <TypingHelp hint={warning.hint} close={() => dismiss(key)} /> : <HelpDoor />;
  }
  return { help, writing, open, flagged };
}

export function Safety({ open, children, onSave }: { open: boolean; onSave: () => void; children: React.ReactNode }) {
  return <HelpFirst>
    <form onSubmit={event => {
      event.preventDefault();
      if (!open) onSave();
    }}>
      <fieldset disabled={open}>{children}</fieldset>
    </form>
  </HelpFirst>;
}
