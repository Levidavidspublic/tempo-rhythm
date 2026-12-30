"use client";

import * as React from "react";
import { portalHome } from "@/components/ui/portal";
import { cn } from "@/lib/utils";
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import { useComposedRefs } from "radix-ui/internal";

/** The button of the list, so the list can give the focus back to it. */
const TriggerContext = React.createContext<React.RefObject<HTMLButtonElement | null>>({
  current: null,
});

function Select({ ...props }: React.ComponentProps<typeof SelectPrimitive.Root>) {
  const trigger = React.useRef<HTMLButtonElement>(null);
  return (
    <TriggerContext value={trigger}>
      <SelectPrimitive.Root data-slot="select" autoComplete="off" {...props} />
    </TriggerContext>
  );
}

function SelectGroup({ ...props }: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

function SelectValue({ ...props }: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ref,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "sm" | "default";
}) {
  return (
    <SelectPrimitive.Trigger
      ref={useComposedRefs(ref, React.use(TriggerContext))}
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        "flex w-fit items-center cursor-pointer justify-between gap-2 rounded-md border border-input bg-card px-3 py-2 text-base font-normal text-foreground transition-shadow disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive data-[placeholder]:text-muted-foreground data-[size=default]:min-h-11 data-[size=sm]:min-h-9 data-[size=sm]:text-sm *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:text-start [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="size-4" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

/**
 * Radix gives the focus back in a timer. Until then nothing has it: a quick Tab starts at the top of
 * the page, and a quick Enter lands on the list again. Radix draws the choices once more, outside the
 * page, as soon as the list is gone. This is drawn with them, so the button has the focus before the
 * next key.
 */
function GiveBack({
  closed,
  trigger,
}: {
  closed: React.RefObject<boolean>;
  trigger: React.RefObject<HTMLButtonElement | null>;
}) {
  React.useLayoutEffect(() => {
    if (!closed.current) return;
    closed.current = false;
    trigger.current?.focus({ preventScroll: true });
  }, [closed, trigger]);
  return null;
}

function SelectContent({
  className,
  children,
  position = "popper",
  align = "start",
  ref,
  onCloseAutoFocus,
  onKeyDown,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  const trigger = React.use(TriggerContext);
  // True from the moment the open list leaves the page.
  const closed = React.useRef(false);
  const watch = React.useCallback((list: HTMLDivElement | null) => {
    closed.current = !list;
  }, []);
  return (
    <SelectPrimitive.Portal container={portalHome()}>
      <SelectPrimitive.Content
        ref={useComposedRefs(ref, watch)}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          // The timer of Radix: only for a focus that is nowhere (or on the invisible edge of a sheet),
          // never away from where someone is now.
          const now = document.activeElement;
          if (now && !now.matches("body, [data-radix-focus-guard]")) event.preventDefault();
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          // This Enter has chosen. It must not press the button too, which has the focus by now.
          if (event.key === "Enter") event.preventDefault();
        }}
        data-slot="select-content"
        className={cn(
          "relative z-50 max-h-(--radix-select-content-available-height) max-w-[calc(100vw-1rem)] min-w-(--radix-select-trigger-width) origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-float data-[state=open]:animate-float",
          position === "popper" &&
            "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
          className
        )}
        position={position}
        align={align}
        {...props}
      >
        <GiveBack closed={closed} trigger={trigger} />
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          className={cn(
            "p-1",
            position === "popper" && "w-full min-w-(--radix-select-trigger-width) scroll-my-1"
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

function SelectLabel({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn("px-2 py-1.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

function SelectItem({
  className,
  onPointerLeave,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        // A sheet settling under a stationary mouse can fire pointerleave. Radix would
        // move focus to the list itself, so the next Enter would choose nothing.
        if (event.currentTarget.matches(":focus-visible")) event.preventDefault();
      }}
      className={cn(
        "relative flex w-full min-h-11 cursor-pointer items-center gap-2 rounded-sm py-2 pr-9 pl-3 text-base/snug select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <span
        data-slot="select-item-indicator"
        className="absolute right-2 flex size-3.5 items-center justify-center"
      >
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn("flex cursor-default items-center justify-center py-1", className)}
      {...props}
    >
      <ChevronUpIcon className="size-4" />
    </SelectPrimitive.ScrollUpButton>
  );
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn("flex cursor-default items-center justify-center py-1", className)}
      {...props}
    >
      <ChevronDownIcon className="size-4" />
    </SelectPrimitive.ScrollDownButton>
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
