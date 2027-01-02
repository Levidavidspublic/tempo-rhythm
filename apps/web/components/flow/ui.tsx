import { useRangeEditor } from "@/lib/i18n/ranges";
import {
  type ChangeEvent,
  type ComponentProps,
  createContext,
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button as ButtonPart } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  Empty as EmptyPart,
} from "@/components/ui/empty";
import { FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  SelectContent,
  SelectItem,
  Select as SelectPart,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type {
  Account,
  Approval,
  Backend,
  Connection,
  FailureCode,
  Fields,
  Tables,
} from "@/lib/insforge/flow/contract";
import type { calendar } from "@/lib/insforge/flow/dates";
import type { operations } from "@/lib/insforge/flow/operations";
import type { Timer } from "./Life";
import type { candidates } from "./Memory";
import { betaScreens, screenName, type Screen } from "./routes";

export type Device = {
  largeText: boolean;
  readingMode: boolean;
  reducedMotion: boolean;
  plainMode: boolean;
};
export type Answer = { answer: "now" | "snooze" | "notToday"; until: number | null };
export function elapsed(timer: Timer, now: number) {
  return Math.max(0, (timer.pausedAt ?? now) - timer.startedAt - timer.pausedMs);
}

export type View = ReturnType<typeof operations> & {
  failure?: FailureCode;
  /** The same as the Reload button beside the failure at the top of the page. */
  reload?: () => void;
  taskSaved?: () => void;
  screen: Screen;
  id: string;
  /** One object for each go(screen, id), so that the same id asked for twice counts twice. */
  asked?: { id: string };
  rows: Tables;
  uid: string;
  client: Backend;
  readPlannedTasks: () => Promise<Tables["tasks"]>;
  account: Account;
  mock: boolean;
  day: string;
  cal: ReturnType<typeof calendar>;
  prefs: Fields["user_preferences"];
  device: Device;
  toggle: (key: keyof Device) => void;
  go: (screen: Screen, id?: string) => void;
  run: (write: () => Promise<unknown>, after?: () => void) => void;
  exit: () => void;
  preferences: (fields: Fields["user_preferences"]) => Promise<void>;
  refreshAccount: () => Promise<void>;
  focus?: Timer;
  /** A function gets the timer that runs now. Late work uses it, so it can only end its own timer. */
  setFocus: (timer?: Timer | ((now?: Timer) => Timer | undefined)) => void;
  memoryReview: ReturnType<typeof candidates>;
  setMemoryReview: React.Dispatch<React.SetStateAction<View["memoryReview"]>>;
  draft: string;
  setDraft: (s: string) => void;
  answers: Record<string, Answer>;
  answer: (id: string, a: Answer) => void;
  queue: Approval[];
  connection: Connection;
};
export const Context = createContext<View | null>(null);
export function useFlow() {
  const view = useContext(Context);
  if (!view) throw new Error("Missing flow provider");
  return view;
}
/** The words screens already put in className, and the part's own look for each. */
const looks = [
  ["primary", "default", "self-start"],
  ["link", "link", "justify-start px-1.5 text-start"],
  ["remove", "link", "justify-start px-1.5 text-start text-sm text-muted-foreground"],
  ["quiet-button", "ghost", ""],
  ["text", "ghost", "justify-start px-1.5 text-start font-normal"],
] as const;
function disabledHint({ children, "aria-label": label }: ComponentProps<"button">) {
  const name = label ?? (typeof children === "string" ? children : "");
  if (name.startsWith("Remove step")) return "Keep at least one step.";
  if (name.startsWith("Mood ")) return "Finish editing the plan first.";
  if (Array.isArray(children) && children[0] === "Add to plan (")
    return "Keep 1 to 100 tasks with titles of 1 to 500 characters.";
  switch (name) {
    case "Move up":
      return "Already first.";
    case "Move down":
      return "Already last.";
    case "Next":
      return "All steps complete.";
    case "Keep selected":
      return "Select a memory first.";
    case "Approve":
      return "Already approved.";
    case "Revoke":
      return "Already revoked.";
    case "Save elapsed time":
    case "Save without the task":
      return "Record some time, up to 8 hours.";
    case "Add a step":
      return "This list has reached 100 steps.";
    case "Mark all as read":
      return "Everything is read.";
    case "Enable":
      return "Accept a phrase first.";
    case "Look up":
      return "Enter a search and finish any current review first.";
    case "Open builder":
      return "Write a heading first.";
    case "Insert":
      return "Write a task first.";
    case "Find a skill for this task":
    case "Plan tasks":
    case "Note":
    case "Template":
      return "Write something first.";
    case "Review tasks":
    case "Sort it for me":
      return "Enter text and finish any current review first.";
    case "Forget all":
      return "No memories to forget.";
    default:
      return "Wait for the current request to finish.";
  }
}
export function Button({
  className,
  disabledReason,
  ...props
}: ComponentProps<"button"> & {
  disabledReason?: string;
}) {
  const hint = useId();
  const reason = props.disabled
    ? (disabledReason ?? props.title ?? disabledHint(props))
    : undefined;
  // The adjacent draft actions share the visible instruction under Plan tasks.
  const shared = reason === "Write something first." && props.children !== "Plan tasks";
  const words = className?.split(/\s+/) ?? [];
  const [, variant, more] = looks.find(([word]) => words.includes(word)) ?? ["", "outline", ""];
  return (
    <>
      <ButtonPart
        type="button"
        variant={variant}
        size="touch"
        className={cn(more, className)}
        {...props}
        aria-description={shared ? reason : props["aria-description"]}
        aria-describedby={
          [props["aria-describedby"], !shared && reason && hint].filter(Boolean).join(" ") || undefined
        }
      />
      {reason && !shared && (
        <small id={hint} className="quiet">
          {reason}
        </small>
      )}
    </>
  );
}
export function To({
  screen,
  id,
  children,
  ...props
}: { screen: Screen; id?: string } & Omit<ComponentProps<"button">, "id">) {
  const { go, mock } = useFlow();
  if (!mock && !betaScreens.has(screen)) return null;
  return (
    <Button {...props} onClick={() => go(screen, id)}>
      {children ?? screenName(screen)}
    </Button>
  );
}
// Scroll only the view switcher. Native focus can leave a partly visible button clipped.
function revealView(button: HTMLElement) {
  const row = button.parentElement;
  if (!row || row.scrollWidth <= row.clientWidth) return;
  const box = row.getBoundingClientRect();
  const tab = button.getBoundingClientRect();
  const left = tab.left - box.left;
  const right = tab.right - box.right;
  const offset = tab.width > box.width
    ? getComputedStyle(row).direction === "rtl" ? right : left
    : Math.min(0, left) + Math.max(0, right);
  row.scrollBy({ left: offset, behavior: "instant" });
}

export function Links({
  to,
  segmented = false,
  primary,
}: {
  to: Screen[];
  segmented?: boolean;
  primary?: Screen;
}) {
  const { screen: active } = useFlow();
  const group = useRef<HTMLDivElement>(null);
  const selected = segmented ? to.find(screen => screen === active) : undefined;
  useLayoutEffect(() => {
    const row = group.current;
    if (!row || !selected) return;
    const reveal = () => {
      const button = row.querySelector<HTMLElement>("button:focus") ??
        row.querySelector<HTMLElement>('button[aria-current="page"]');
      if (button) revealView(button);
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    for (const button of row.querySelectorAll("button")) observer.observe(button);
    return () => observer.disconnect();
  }, [selected]);
  const links = to.map((screen) => (
    <To
      key={screen}
      screen={screen}
      onFocus={segmented ? event => revealView(event.currentTarget) : undefined}
      aria-current={active === screen ? "page" : undefined}
      className={primary === screen ? "primary" : undefined}
    />
  ));
  return segmented ? (
    <ButtonGroup ref={group} orientation="apart" className="segmented" onClickCapture={event => {
      const button = (event.target as Element).closest("button");
      if (button) revealView(button);
    }}>
      {links}
    </ButtonGroup>
  ) : (
    <div className="line">{links}</div>
  );
}
/** Nothing to show: one useful sentence, and at most one button that helps. */
export function Empty({
  children,
  action,
}: {
  children?: ReactNode;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <EmptyPart>
      <EmptyHeader>
        <EmptyDescription>{children ?? "What you add will show up here."}</EmptyDescription>
      </EmptyHeader>
      {action && (
        <EmptyContent>
          <Button onClick={action.onClick}>{action.label}</Button>
        </EmptyContent>
      )}
    </EmptyPart>
  );
}
/**
 * Something is on its way: say what, with a few still lines where it will stand. After eight seconds
 * it says that it takes longer, and offers `retry` if the screen gave one.
 */
export function Loading({
  children,
  rows = 3,
  retry,
}: {
  children?: ReactNode;
  rows?: number;
  retry?: () => void;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <EmptyPart data-state="loading">
      <EmptyHeader role="status">
        <EmptyDescription>{children ?? "Loading…"}</EmptyDescription>
        {slow && <EmptyDescription>This takes longer than usual.</EmptyDescription>}
      </EmptyHeader>
      {slow && retry ? (
        <EmptyContent>
          <Button onClick={retry}>Try again</Button>
        </EmptyContent>
      ) : (
        <EmptyContent aria-hidden="true" className="flex-col items-stretch">
          {Array.from({ length: rows }, (_, i) => (
            <Skeleton key={i} className={cn("h-4", i % 2 ? "w-2/5" : "w-3/5")} />
          ))}
        </EmptyContent>
      )}
    </EmptyPart>
  );
}
/** It went wrong: one sentence without blame, and the one thing to do next. */
export function Problem({
  children,
  action,
}: {
  children?: ReactNode;
  action: { label: string; onClick: () => void };
}) {
  return (
    <EmptyPart data-state="error">
      <EmptyHeader role="alert" data-slot="empty-header">
        <EmptyDescription>{children ?? "This did not load."}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={action.onClick}>{action.label}</Button>
      </EmptyContent>
    </EmptyPart>
  );
}
export function Missing({ back = "today" }: { back?: Screen }) {
  return (
    <EmptyPart>
      <EmptyHeader>
        <EmptyDescription>This item is unavailable.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <To screen={back}>Go back</To>
      </EmptyContent>
    </EmptyPart>
  );
}
/** The label stands round its control, so pressing the words reaches the control. */
const labelled = "w-auto flex-col items-stretch gap-1.5 select-auto";
/** What a screen reads from an event: the value and the name. A part that is not an input has no event of its own. */
const changed = <T,>(value: string, name?: string) =>
  ({ target: { value, name }, currentTarget: { value, name } }) as unknown as ChangeEvent<T>;

export function Field({ label, ...props }: { label: string } & ComponentProps<"input">) {
  const id = useId();
  const isTitle = (props.name === "title" || ["Title", "Quick add", "Habit", "After", "New step"].includes(label)) && typeof props.value === "string";
  const title = isTitle ? String(props.value) : "";
  const editor = useRangeEditor(title, value => props.onChange?.(changed(value, props.name)));
  const isolated = title !== editor.value;
  if (props.type === "range") {
    const { type: _, value, defaultValue, min, max, step, onChange, name, disabled } = props;
    const [low, high, by] = [Number(min ?? 0), Number(max ?? 100), Number(step ?? 1) || 1];
    // Like the browser's own: with no value it starts at the step nearest the middle.
    const middle = low + Math.round((high - low) / 2 / by) * by;
    return (
      <FieldLabel className={labelled}>
        <span id={id}>{label}</span>
        <Slider
          id={props.id}
          dir={props.dir as "ltr" | "rtl" | undefined}
          className={cn("min-h-11", props.className)}
          aria-describedby={props["aria-describedby"]}
          aria-labelledby={id}
          name={name}
          disabled={disabled}
          min={low}
          max={high}
          step={by}
          value={value === undefined ? undefined : [Number(value)]}
          defaultValue={[Number(defaultValue ?? middle)]}
          onValueChange={([next]) => onChange?.(changed(String(next), name))}
        />
      </FieldLabel>
    );
  }
  return (
    <FieldLabel className={labelled}>
      {label}
      <Input
        dir={["date", "time", "number", "email"].includes(props.type ?? "") ? "ltr" : "auto"}
        {...props}
        {...(isTitle && {
          name: isolated ? undefined : props.name,
          ...editor,
        })}
      />
      {isolated && props.name && <Input type="hidden" name={props.name} value={title} disabled={props.disabled} />}
    </FieldLabel>
  );
}
export function Area({ label, ...props }: { label: string } & ComponentProps<"textarea">) {
  const format = typeof props.value === "string" &&
    ["Description", "Reflection", "What’s on your mind?", "Your draft"].includes(label);
  const plain = format ? String(props.value) : "";
  const editor = useRangeEditor(plain, value => props.onChange?.(changed(value, props.name)));
  const isolated = plain !== editor.value;
  return (
    <FieldLabel className={labelled}>
      {label}
      <Textarea dir="auto" rows={5} {...props}
        {...(format && { ...editor, name: isolated ? undefined : props.name })} />
      {isolated && props.name && <Input type="hidden" name={props.name} value={plain} disabled={props.disabled} />}
    </FieldLabel>
  );
}
export function Select({
  label,
  items,
  value,
  defaultValue,
  onChange,
  name,
  disabled,
  required,
  className,
  ...props
}: { label: string; items: Record<string, string> } & Pick<
  ComponentProps<"select">,
  | "value"
  | "defaultValue"
  | "onChange"
  | "name"
  | "disabled"
  | "required"
  | "className"
  | "id"
  | "aria-describedby"
>) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  // Like a list the browser draws: a value that is not in it shows the first one.
  const known = (v: unknown) =>
    v != null && String(v) in items ? String(v) : Object.keys(items)[0];
  const [own, setOwn] = useState(() => known(defaultValue));
  const shown = known(value ?? own);
  // Clearing the form puts a list that keeps its own value back. A list the screen controls stays as it is.
  const resetting = useRef(false);
  useEffect(() => {
    const form = trigger.current?.form;
    const mark = () => {
      resetting.current = true;
      setTimeout(() => {
        resetting.current = false;
      });
    };
    form?.addEventListener("reset", mark, true);
    return () => form?.removeEventListener("reset", mark, true);
  }, []);
  return (
    <FieldLabel
      className={labelled}
      onClick={(e: MouseEvent) => {
        // Pressing the words goes to the control. Only the control itself opens the list.
        if (trigger.current?.contains(e.target as Node)) return;
        e.preventDefault();
        trigger.current?.focus();
      }}
    >
      <span id={id}>{label}</span>
      <SelectPart
        name={name}
        value={shown}
        disabled={disabled}
        required={required}
        onValueChange={(next) => {
          if (value == null) setOwn(next);
          if (resetting.current) return;
          onChange?.(changed(next, name));
        }}
      >
        <SelectTrigger
          ref={trigger}
          aria-labelledby={id}
          data-name={name}
          data-value={shown}
          className={cn("w-full", className)}
          {...props}
        >
          <SelectValue placeholder={items[shown]}>{items[shown]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(items).map(([key, title]) => (
            <SelectItem key={key} value={key} data-value={key}>
              <span dir="auto">{title}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </SelectPart>
    </FieldLabel>
  );
}
export const value = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
export function Form({
  submit,
  children,
  label,
  clear,
  after,
  className,
  primary = true,
}: {
  primary?: boolean;
  submit: (data: FormData) => Promise<unknown>;
  children: ReactNode;
  label?: string;
  clear?: boolean;
  after?: () => void;
  className?: string;
}) {
  const { run, failure } = useFlow();
  return (
    <form
      aria-describedby={failure ? "flow-error" : undefined}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget,
          data = new FormData(form);
        run(
          () => submit(data),
          () => {
            if (clear) form.reset();
            after?.();
          }
        );
      }}
    >
      {children}
      <Button className={primary ? "primary" : undefined} type="submit">
        {label ?? "Save"}
      </Button>
    </form>
  );
}
/**
 * Where the focus goes when a sheet closes: to what opened it. While a save runs that is off, so wait for it.
 * Gone, or moved to another list: the next row, else the list's heading, else the page. Never nowhere.
 * Whoever went somewhere else in the meantime stays there.
 */
function wayBack() {
  const opener = document.activeElement as HTMLElement | null;
  const page = document.getElementById("flow-content");
  const fields = opener?.closest(".content > fieldset");
  const lists: Element[] = [];
  const inner = "section, ul, ol, tbody, fieldset";
  for (let el = opener?.parentElement?.closest(inner); el; el = el.parentElement?.closest(inner))
    lists.push(el);
  // The row is what stands in the list itself. The rows after it are the ones that look the same.
  const row = lists[0] && [...lists[0].children].find((el) => el.contains(opener));
  const at = row && opener ? [...row.querySelectorAll(opener.tagName)].indexOf(opener) : -1;
  const later: Element[] = [];
  for (let el = row?.nextElementSibling; row && el; el = el.nextElementSibling)
    if (el.tagName === row.tagName && el.className === row.className) later.push(el);

  /** True when there is nothing left to wait for. */
  const go = () => {
    const now = document.activeElement;
    if (now && now !== document.body && !now.matches(":disabled")) return true;
    if (page && !page.isConnected) return true;
    const busy = fields?.isConnected && fields.getAttribute("aria-busy") === "true";
    if (busy) return false;
    if (opener && opener !== document.body && opener.isConnected) {
      if (!opener.matches(":disabled")) {
        opener.focus();
        return true;
      }
      // Off, and no save runs: the page asks for a reload first, and says so.
      if (fields?.getAttribute("aria-busy") !== "false" || !fields.matches(":disabled"))
        return false;
    } else {
      const next = later
        .filter((el) => el.isConnected)
        .map((el) => (at < 0 ? el : el.querySelectorAll(opener?.tagName ?? "button")[at]))
        .find((el) => el && !el.matches(":disabled"));
      const heading = lists
        .filter((el) => el.isConnected)
        .map((el) => el.querySelector("h1, h2, h3"))
        .find(Boolean);
      const place = (next ?? heading) as HTMLElement | undefined;
      if (place) {
        if (place === heading) place.tabIndex = -1;
        place.focus();
        return true;
      }
    }
    page?.focus({ preventScroll: true });
    return true;
  };
  return () => {
    if (go()) return;
    const watch = new MutationObserver(() => go() && watch.disconnect());
    watch.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["disabled", "aria-busy"],
    });
  };
}
/**
 * On a phone: while the keyboard is open, a sheet with help stands above it (`data-help-sheet=""`, coach.css).
 * The sheet does not change under a finger: what is pressed stays where it is until the tap is over.
 */
function aboveKeyboard(box: HTMLElement | null) {
  const view = window.visualViewport;
  if (!box || !view) return;
  // Upright or on its side. It can be turned while the sheet is open, so this is asked each time.
  const phone = matchMedia("(max-width: 640px), (max-height: 480px)");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  const fit = () => {
    if (!held) box.dataset.helpSheet = phone.matches && view.height * view.scale < innerHeight - 100 ? "" : "rest";
  };
  const hold = () => {
    if (box.dataset.helpSheet || !box.querySelector(":scope > .writing-phones")) return;
    clearTimeout(timer);
    held = true;
    const { top, height } = getComputedStyle(box);
    Object.assign(box.style, { top, height, bottom: "auto", maxHeight: "none" });
  };
  // The click of a tap can come a little after the finger is up.
  const release = () => {
    if (!held) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      held = false;
      Object.assign(box.style, { top: "", height: "", bottom: "", maxHeight: "" });
      fit();
    }, 300);
  };
  const stop = new AbortController();
  const { signal } = stop;
  view.addEventListener("resize", fit, { signal });
  phone.addEventListener("change", fit, { signal });
  box.addEventListener("pointerdown", hold, { signal });
  window.addEventListener("pointerup", release, { signal });
  window.addEventListener("pointercancel", release, { signal });
  fit();
  return () => {
    clearTimeout(timer);
    stop.abort();
  };
}
/**
 * It is drawn inside the page's own fieldset (see `portalHome`), so a running save switches its fields off as well.
 * DialogContent supplies 90dvh and vertical scrolling.
 */
export function Sheet({
  close,
  label,
  children,
}: {
  close: () => void;
  label: string;
  children: ReactNode;
}) {
  const { failure } = useFlow();
  // It opens as soon as it is drawn, so remember what had the focus, and give it back.
  const [back] = useState(() => (typeof document === "undefined" ? undefined : wayBack()));
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        hideCloseButton
        ref={aboveKeyboard}
        data-help-sheet="rest"
        aria-describedby={undefined}
        // A press beside it must not throw away what is typed. Escape and Close do close it.
        onInteractOutside={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          back?.();
        }}
        className="max-w-140 sm:max-w-140 max-sm:top-auto max-sm:right-0 max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[calc(--spacing(6)+env(safe-area-inset-bottom))]"
      >
        <DialogHeader className="flex-row items-center justify-between gap-2 text-start">
          <DialogTitle>{label}</DialogTitle>
          <Button onClick={close}>Close</Button>
        </DialogHeader>
        {failure && (
          <FieldError>
            {failure === "validation"
              ? "Check your input, including the local time range."
              : "Couldn’t save. Close this panel to check the current record."}
          </FieldError>
        )}
        {children}
      </DialogContent>
    </Dialog>
  );
}
export const levels = {
  high: "High",
  medium: "Medium",
  low: "Low",
};
export const statuses = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
  cancelled: "Cancelled",
};
export function Remove({ onClick }: { onClick: () => Promise<unknown> }) {
  const { run } = useFlow();
  return (
    <Button className="remove" onClick={() => run(onClick)}>
      Remove
    </Button>
  );
}
