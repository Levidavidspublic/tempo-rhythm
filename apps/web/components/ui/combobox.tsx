"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";

/**
 * A select with a search box, for long lists. The registry's own combobox needs Base UI, and this
 * app has one primitive base, Radix. So this is shadcn's older recipe: popover and command.
 */
function Combobox({
  items,
  value,
  onValueChange,
  name,
  label,
  placeholder = "Choose one",
  empty = "Nothing matches. Try another word.",
  className,
  disabled,
}: {
  items: { value: string; label: string }[];
  value: string;
  onValueChange: (value: string) => void;
  /** Also puts the value in the form it stands in. */
  name?: string;
  /** What the control is for. Screen readers say it, and the search box uses it. */
  label: string;
  placeholder?: string;
  empty?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const chosen = items.find((item) => item.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          role="combobox"
          variant="outline"
          size="touch"
          data-slot="combobox-trigger"
          aria-expanded={open}
          aria-label={chosen ? `${label}: ${chosen.label}` : label}
          disabled={disabled}
          className={cn("w-full justify-between font-normal", className)}
        >
          <span dir="auto" className={cn("truncate", !chosen && "text-muted-foreground")}>
            {chosen?.label ?? placeholder}
          </span>
          <ChevronsUpDownIcon className="size-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-56 p-0">
        <Command label={label}>
          <CommandInput placeholder={label} />
          <CommandList>
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {items.map((item) => (
                <CommandItem
                  key={item.value}
                  value={item.value}
                  keywords={[item.label]}
                  onSelect={() => {
                    onValueChange(item.value);
                    setOpen(false);
                  }}
                >
                  <span dir="auto">{item.label}</span>
                  {item.value === value && <CheckIcon className="ml-auto" aria-label="Chosen" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export { Combobox };
