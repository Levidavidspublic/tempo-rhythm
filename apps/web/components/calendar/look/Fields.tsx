import { useEffect, useRef, useState } from "react";
import { Choice, DateField, TextField, TimeField } from "@/components/look";

/** A day, a time and a length in our own pickers. The form around them reads them by name, as it reads plain fields. */
export function WhenFields({ day, time, length, least, most, now, weekStart, changed }: {
  day: string; time: string; length: string; least: number; most?: number; now: string; weekStart: 0 | 1 | 6;
  /** After the form holds the new value. */
  changed: (form: HTMLFormElement) => void;
}) {
  const [at, set] = useState({ day, time, length });
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(changed);
  useEffect(() => { latest.current = changed; });
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after each new value stands in the form
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const form = box.current?.closest("form");
    if (form) latest.current(form);
  }, [at]);
  const minutes = Number(at.length);
  const wrong = !Number.isInteger(minutes) || minutes < least || (most !== undefined && minutes > most);
  return (
    <div ref={box} className="cal-when-fields">
      <DateField name="date" label="Day" value={at.day} now={now} weekStart={weekStart} onChange={(next) => set({ ...at, day: next })} />
      <TimeField name="time" label="Starts" value={at.time} onChange={(next) => set({ ...at, time: next })} />
      <div className="cal-length">
        <TextField name="length" label="Minutes" inputMode="numeric" value={at.length} error={at.length && wrong ? (most ? "From " + least + " to " + most + " minutes." : "One minute or more.") : undefined} onChange={(event) => set({ ...at, length: event.target.value })} />
        <div className="look-choices">{["15", "30", "60", "90"].map((one) => <Choice key={one} pressed={at.length === one} onClick={() => set({ ...at, length: one })}>{Number(one) < 60 ? one + " min" : one === "60" ? "1 hour" : "1 h 30"}</Choice>)}</div>
      </div>
    </div>
  );
}
