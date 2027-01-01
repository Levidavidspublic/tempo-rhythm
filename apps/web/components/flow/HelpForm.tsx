import { type ReactNode, useRef, useState } from "react";
import { Help, useHelpGate, type Warning } from "@/components/coach-crisis/Help";

/**
 * HelpFirst for a form whose words only the browser holds. It reads the fields when the form is sent: help stands in front
 * of the form then, and nothing is sent while it does. A form that knows its own words uses HelpFirst, which also reads while
 * somebody types.
 */
export function HelpForm({ goal: name = "goal", className, children }: { goal?: string; className?: string; children: ReactNode }) {
  const gate = useHelpGate();
  const returnTo = useRef<HTMLElement | null>(null);
  const [help, setHelp] = useState<Warning>();
  return (
    <section
      className={className}
      onInput={() => { gate.reset(); setHelp(undefined); }}
      onSubmitCapture={(event) => {
        if (!(event.target instanceof HTMLFormElement)) return;
        const data = new FormData(event.target);
        const goal = String(data.get(name));
        const doneWhen = String(data.get("doneWhen") ?? "");
        const warning = gate.read(doneWhen, [goal], goal);
        if (warning) {
          event.preventDefault();
          event.stopPropagation();
          const form = event.target;
          returnTo.current = form.querySelector("input:focus, textarea:focus") ?? form.querySelector("textarea");
          setHelp(warning);
        }
      }}
    >
      {help && <Help hint={help.hint} close={() => { gate.close(help); setHelp(undefined); returnTo.current?.focus(); }} />}
      {children}
    </section>
  );
}
