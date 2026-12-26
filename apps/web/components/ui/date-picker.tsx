"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CalendarIcon } from "lucide-react";

const toDate = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return year && month && date ? new Date(year, month - 1, date) : undefined;
};
const toDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** One day, as "2026-12-24" in and out, and in words on the button. shadcn's recipe: popover and calendar. */
function DatePicker({
  value,
  onValueChange,
  name,
  label,
  min,
  max,
  weekStartsOn = 1,
  compact,
  className,
  disabled,
}: {
  value: string;
  onValueChange: (day: string) => void;
  /** Also puts the day in the form it stands in. */
  name?: string;
  /** What the day is for. Screen readers say it before the day. */
  label: string;
  min?: string;
  max?: string;
  weekStartsOn?: 0 | 1 | 6;
  compact?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const chosen = toDate(value);
  const from = min ? toDate(min) : undefined;
  const to = max ? toDate(max) : undefined;
  const words = chosen
    ? chosen.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "Choose a day";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="touch"
          data-slot="date-picker-trigger"
          aria-label={`${label}: ${words}`}
          disabled={disabled}
          title={compact ? words : undefined}
          className={cn("justify-start font-normal", compact && "size-11 justify-center p-0", className)}
        >
          <CalendarIcon className="size-4" aria-hidden="true" />
          {!compact && words}
        </Button>
      </PopoverTrigger>
      {name && <Input type="hidden" name={name} value={value} disabled={disabled} />}
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          required
          autoFocus
          weekStartsOn={weekStartsOn}
          selected={chosen}
          defaultMonth={chosen}
          disabled={[...(from ? [{ before: from }] : []), ...(to ? [{ after: to }] : [])]}
          onSelect={(date: Date) => {
            onValueChange(toDay(date));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker };
