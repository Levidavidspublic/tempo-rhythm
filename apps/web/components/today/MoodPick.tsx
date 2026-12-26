import { ChevronDown } from "lucide-react";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "../flow/ui";
import { feelings } from "./coach-word";

const useSlot = typeof window === "undefined" ? () => {} : useLayoutEffect;

/** Beside the date at the top of the page, or under it when there is no room. */
export function BesideDate({ children }: { children: ReactNode }) {
  const [slot, set] = useState<Element | null>(null);
  useSlot(() => set(document.querySelector(".page-head .day-slot")), []);
  return slot ? createPortal(children, slot) : children;
}

/** What is known about the day, out of the way: behind the feeling. Practice has no feelings, only this. */
export function AboutDay({ children }: { children: ReactNode }) {
  return (
    <section className="day-mood">
      <Popover>
        <PopoverTrigger asChild>
          <Button className="quiet-button day-feeling">
            About today
            <ChevronDown size={17} aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="About today" className="day-scale">
          {children}
        </PopoverContent>
      </Popover>
    </section>
  );
}

/** "How are you feeling?", folded into one small button. Five steps, in words. */
export function MoodPick({ mood, note, warn, editing, choose, about }: {
  mood: number | null;
  note: string;
  /** The note matters now, so it is also said beside the button. */
  warn: boolean;
  editing: boolean;
  choose: (mood: number) => void;
  about?: ReactNode;
}) {
  const [open, set] = useState(false);
  return (
    <section className="day-mood">
      <Popover open={open} onOpenChange={set}>
        <PopoverTrigger asChild>
          <Button className="quiet-button day-feeling">
            {mood ? `Feeling ${feelings[mood - 1].toLowerCase()}` : "How are you feeling?"}
            <ChevronDown size={17} aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="How are you feeling?" className="day-scale">
          <h2>How are you feeling?</h2>
          {feelings.map((feeling, i) => (
            <Button
              key={feeling}
              className="quiet-button"
              disabled={i < 2 && editing}
              aria-pressed={mood === i + 1}
              onClick={() => {
                set(false);
                choose(i + 1);
              }}
            >
              {feeling}
            </Button>
          ))}
          <small>{note}</small>
          {about}
        </PopoverContent>
      </Popover>
      {warn && !open && <small>{note}</small>}
    </section>
  );
}
