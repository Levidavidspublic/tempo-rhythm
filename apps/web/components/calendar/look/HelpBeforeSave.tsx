import { type ReactNode, useRef, useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { useNewLook } from "@/components/look/mark";
import { splitPlace } from "@/lib/calendar/sentence";

const titleOf = (form: HTMLFormElement) => String(new FormData(form).get("title") ?? "");

/** Around a form of the calendar. Words of danger in the name or the place never become an appointment: nothing is saved,
    the words stay, and help stands above them until they are changed. */
export function HelpBeforeSave({ children }: { children: ReactNode }) {
  const fresh = useNewLook();
  const gate = useHelpGate();
  const form = useRef<HTMLFormElement | null>(null);
  const [stopped, stop] = useState("");
  const read = (title: string) => {
    const { name, place } = splitPlace(title);
    return title.trim() ? gate.read(place, [title], name) : null;
  };
  const warning = stopped ? read(stopped) : null;
  if (!fresh) return children;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only listens to the form inside it
    <div className="cal-help-first"
      onSubmitCapture={(event) => {
        form.current = event.target as HTMLFormElement;
        const title = titleOf(form.current);
        if (!read(title)) return stop("");
        event.preventDefault();
        event.stopPropagation();
        stop(title);
      }}
      onInput={() => {
        // The whole title is put together from its two fields with the next drawing.
        if (stopped) requestAnimationFrame(() => stop(form.current?.isConnected ? titleOf(form.current) : ""));
      }}>
      {warning && <Help line={warning.line} hint={warning.hint} close={() => {
        gate.close(warning);
        stop("");
        form.current?.querySelector<HTMLElement>("input:not([type=hidden]), textarea")?.focus();
      }} />}
      {children}
    </div>
  );
}
