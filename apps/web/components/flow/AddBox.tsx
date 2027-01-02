import { ArrowUp } from "lucide-react";
import { type ReactNode, type RefObject, useLayoutEffect } from "react";
import { WritingArea } from "@/components/coach-crisis/WritingField";
import { Ear, EarLine } from "@/components/ear/Ear";
import { DateField, Round, TimeField } from "@/components/look";

/** One field that adds tasks. Enter adds, Shift and Enter begins a list. `line`: everything on one line, for a long page. */
export function AddBox({ box, line, value, onChange, list, busy, off, send, name, hint, day, time, children, notes }: {
  box: RefObject<HTMLTextAreaElement | null>;
  line?: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Enter starts a new line instead. */
  list: boolean;
  busy: boolean;
  off: boolean;
  /** What the round button does, in words. */
  send: string;
  name: string;
  hint: string;
  day: { value: string; words: string; locale: string; off: boolean; onChange: (day: string) => void };
  /** When on that day. An empty string is "no time". */
  time?: { value: string; onChange: (time: string) => void };
  /** Small choices. */
  children?: ReactNode;
  /** Help first, then what the person should know about the words. */
  notes?: ReactNode;
}) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the words
  useLayoutEffect(() => {
    const area = box.current;
    if (!area || CSS.supports("field-sizing", "content")) return;
    area.style.height = "auto";
    area.style.height = area.scrollHeight + "px";
  }, [value]);
  return (
    <>
      <WritingArea ref={box} dir="auto" rows={1} required name={name} aria-label="Quick add" placeholder={hint} value={value}
        enterKeyHint={list ? "enter" : "done"}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (!(event.metaKey || event.ctrlKey) && (list || event.shiftKey)) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }} />
      {notes}
      <EarLine />
      <div className="look-message-foot" data-line={line || undefined}>
        <div className="look-choices">
          {children}
          <DateField label="Day to work on it" pill={day.words} value={day.value} locale={day.locale} disabled={day.off} onChange={day.onChange} />
          {time && <TimeField label="Time" pill clear="No time" value={time.value} locale={day.locale} disabled={day.off} onChange={time.onChange} />}
        </div>
        <div className="look-message-go">
          <Ear off={busy} />
          <Round type="submit" aria-label={send} busy={busy} disabled={off}>{!busy && <ArrowUp aria-hidden="true" size={20} />}</Round>
        </div>
      </div>
    </>
  );
}
