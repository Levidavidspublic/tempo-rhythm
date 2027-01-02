import { Spoken } from "@/components/ear/Ear";
import { bands } from "@/lib/quiet";
import { HelpBeforeSave } from "./look/HelpBeforeSave";
import { useQuiet } from "@/lib/quiet-store";
import { QuietTimes } from "../flow/Quiet";
import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentType,
} from "react";
import { flushSync } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ButtonGroup } from "@/components/ui/button-group";
import { Button, Empty, Field, Sheet, To, useFlow, value } from "../flow/ui";
import { Drafts, type SessionDrafts } from "../flow/Pages";
import { checkDays, checkTime as checkPlacement } from "@/lib/insforge/flow/operations";
import { callToday } from "../flow/Plan";
import { calendar, iso, minutes, shift, validDay } from "@/lib/insforge/flow/dates";
import { fail, reason, uuid, type Row } from "@/lib/insforge/flow/contract";
import { leftSince } from "@/lib/self/discard";
import { opens } from "@/lib/self/look";
import { words } from "@/lib/time/words";
import {
  datesFor,
  duration,
  gaps,
  itemsOn,
  minute,
  moveInput,
  placement,
  planTime,
  views,
  type Item,
  type Mode,
} from "@/lib/calendar/schedule";
import { overlapHint } from "@/lib/calendar/overlap";
import { Timeline } from "./Timeline";
import { useDrag } from "./useDrag";
import type { CalendarPort } from "@/lib/parts/calendars/model";
import { Lit, Quiet, TextField } from "@/components/look";
import { WhenFields } from "./look/Fields";
import { useNewLook } from "@/components/look/mark";
import { editEvent } from "@/lib/calendar/editEvent";
import { splitPlace, type Understood } from "@/lib/calendar/sentence";
import {
  verifyDraft,
  invalidTime,
  skippedTime,
  removedDraft,
  checkFailed,
  changedDuringSave,
  confirmDraft,
  ScheduleNotice,
  entry,
  useSchedule,
} from "./useSchedule";

/** The new look, and its fields. Without its switch nothing of it is loaded. */
const Look = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" ? lazy(() => import("./look/Look")) : null;
const Month = lazy(() => import("./Month").then((m) => ({ default: m.Month })));
const OtherCalendars =
  process.env.NEXT_PUBLIC_TEMPO_PART_CALENDARS === "1"
    ? lazy(() => import("../parts/calendars"))
    : null;

type OutsideFeed = {
  id: string;
  name?: string;
  entries: { title: string; start: number; end: number; allDay: boolean }[];
};
function outsideItems(feeds: OutsideFeed[], cal: ReturnType<typeof calendar>): Item[] {
  const items: Item[] = [];
  for (const feed of feeds) {
    feed.entries.forEach((entry, index) => {
      const id = "feed:" + feed.id + ":" + index + ":" + entry.start;
      if (entry.allDay) {
        const startDate = cal.date(entry.start);
        let endDate = cal.date(entry.end);
        if (endDate <= startDate) endDate = shift(startDate, 1);
        items.push({
          id,
          version: 0,
          title: entry.title,
          startDate,
          endDate,
          startsAtMs: null,
          endsAtMs: null,
        });
        return;
      }
      items.push({
        id,
        version: 0,
        title: entry.title,
        startsAtMs: entry.start,
        endsAtMs: entry.end,
      });
    });
  }
  return items;
}

/** For a warning about the hours: names without their places, and nothing that is there all day. */
const plainNames = (items: Item[]) => items.filter((item) => !item.startDate).map((item) => ({ ...item, title: splitPlace(item.title).name }));

type Task = Row<"tasks">;
type EventRow = Omit<Row<"calendar_events">, "createdAt">;
function asEvent(item?: Item): EventRow | undefined {
  if (!item || item.localDate) return;
  return { ...item, _id: item.id, updatedAt: item.version };
}
export type EventProps = {
  items: Item[];
  day: string;
  event: EventRow | null;
  scope: string;
  close: () => void;
  save: ReturnType<typeof useSchedule>["save"];
  tell: (message: string) => void;
  acknowledge: ReturnType<typeof useSchedule>["acknowledge"];
  message: string;
  busy: boolean;
  /** Only in the new look: where the form starts, and what it did, so that it can be undone. */
  start?: { at?: number; what?: Understood; title?: string };
  saved?: (change: { ids: string[]; before?: EventRow; after: EventRow }) => void;
  removeIt?: () => void;
  ask?: (text: string) => Promise<boolean>;
};
type Block = Row<"time_blocks">;
function blockBase(block?: Block) {
  return {
    title: block?.title ?? "",
    body: "",
    schedule:
      block &&
      JSON.stringify([block.localDate, block.startsAtMs, block.durationMinutes, block.updatedAt]),
  };
}

export function DraftComparison({
  saved,
  title,
  times,
  keep,
  useSaved,
}: {
  saved: { title: string; times: string };
  title: ReactNode;
  times: string;
  keep: () => void;
  useSaved: () => void;
}) {
  return (
    <section>
      <h3>The saved text changed</h3>
      <p>Saved</p>
      <p dir="auto">{saved.title}</p>
      <p>{saved.times}</p>
      <p>Your draft</p>
      <div dir="auto">{title}</div>
      <p>{times}</p>
      <div className="line">
        <Button onClick={keep}>Keep my draft</Button>
        <Button onClick={useSaved}>Use saved text</Button>
      </div>
    </section>
  );
}

// Commit the choice before requestSubmit runs native constraint validation.
// Even an invalid form must never target the original row again.
export function SeparateSave({ choose, busy }: { choose: () => void; busy: boolean }) {
  return (
    <Button
      type="button"
      disabled={busy}
      onClick={(event) => {
        const form = event.currentTarget.form;
        flushSync(choose);
        form?.requestSubmit();
      }}
    >
      Save as a new one
    </Button>
  );
}

type Draft = {
  copy?: "offer" | "separate";
  existing?: Block;
  compare?: boolean;
  id: string;
  at: number;
  item?: Item;
  task?: Task;
  length: number;
};
const phoneQuery = "(max-width: 760px)";
const isPhone = () => typeof window !== "undefined" && !!window.matchMedia?.(phoneQuery).matches;

// A removed event has no active editor. Keep its words out of the sign-out
// warning once a device copy exists, without overwriting another removed edit.
const removedKey = (uid: string, day: string) => "tempo:removed-event:" + uid + ":" + day + ":";
function recoveredEvent(uid: string, day: string) {
  const prefix = removedKey(uid, day);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const edit: ReturnType<SessionDrafts["pages"]["get"]> = JSON.parse(raw);
      if (opens(uid, edit?.session) && edit?.fields?.start === day && typeof edit.title === "string" &&
          typeof edit.base?.title === "string" && typeof edit.inline === "string" &&
          typeof edit.body === "string" && typeof edit.base.body === "string" &&
          Object.values(edit.fields).every(value => typeof value === "string")) {
        return { key, raw, edit };
      }
    }
  } catch { /* Storage is optional. The active tab can still hold drafts. */ }
}

export function Planner({ EventEditor }: { EventEditor: ComponentType<EventProps> }) {
  const { uid, day: today, id, cal, prefs, client, mock, rows, go, create: createRow } = useFlow();
  const [phone, resize] = useState(isPhone);
  const storage = "tempo-calendar-view:" + uid;
  const [view, setView] = useState<Mode>(() => {
    try {
      const saved = localStorage.getItem(storage);
      return views.find((v) => v === saved) ?? "Day";
    } catch {
      return "Day";
    }
  });
  const fresh = useNewLook() && !!Look;
  // The new look has a list for a week on a phone.
  const mode = phone && view === "Week" && !fresh ? "Day" : view;
  const [day, choose] = useState(id && validDay(id) ? id : today);
  const drafts = useContext(Drafts);
  const [draft, edit] = useState<Draft & { key: string; restored?: Record<string, string> }>();
  const newButton = useRef<HTMLButtonElement>(null);
  const [event, setEvent] = useState<Pick<EventProps, "event" | "scope" | "start">>();
  async function openEvent(row?: EventRow | null, on = day, start?: EventProps["start"]) {
    const current = changeEditor();
    if (row === undefined) return setEvent(undefined);
    offer(undefined);
    const scope = "event:" + (row?._id ?? on);
    const key = "form:" + scope;
    if (!row && drafts) {
      // Prefer active edits and older tab-only copies before device recovery.
      const removed = [...drafts.pages].find(
        ([name, edit]) => name.startsWith("removed:event:") && edit.fields?.start === on
      );
      const recovery = !mock && !removed && !drafts.pages.has(key) ? recoveredEvent(uid, on) : undefined;
      const saved = drafts.pages.get(key) ?? removed?.[1] ?? recovery?.edit;
      if (saved) {
        try {
          row =
            (await client.list(uid, "calendar_events")).find((r) => r._id === saved.inline) ?? null;
        } catch {
          if (current()) tell(checkFailed);
          return;
        }
        if (!current()) return;
        if (!drafts.pages.has(key) && (recovery || (removed && drafts.pages.get(removed[0]) === saved))) {
          if (removed) drafts.pages.delete(removed[0]);
          drafts.pages.set(key, saved);
          drafts.flush();
          if (recovery) {
            try {
              const tab = JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1") ?? "null");
              if (tab?.owner === uid && JSON.stringify(new Map(JSON.parse(tab.data).pages).get(key)) === recovery.raw &&
                  localStorage.getItem(recovery.key) === recovery.raw) localStorage.removeItem(recovery.key);
            } catch { /* Keep the device copy if the handoff was not confirmed. */ }
          }
        }
      }
    }
    setEvent({ event: row, scope, start });
  }
  const [creating, create] = useState(false);
  const [picker, pick] = useState(false);
  const [summary, summarize] = useState("");
  const [timing, setTiming] = useState<{ at: number; length: number }>();
  const [undo, offer] = useState<{ restore: () => void; words?: string }>();
  useEffect(() => {
    // In the new look it stays until the next change, or until somebody closes it.
    if (!undo || undo.words) return;
    const timer = setTimeout(() => offer(undefined), 8000);
    return () => clearTimeout(timer);
  }, [undo]);
  const [sheet, open] = useState(false);
  const [openedCalendars, openCalendars] = useState(false);
  const [feeds, setFeeds] = useState<OutsideFeed[]>([]);
  const outside = outsideItems(feeds, cal);
  const calendarPort: CalendarPort = async (change, revision, zone) => {
    const response = await fetch("/api/parts/calendars", {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({ owner: uid, revision, zone, change }),
    });
    if (!response.ok) {
      if (response.status === 403) setFeeds([]);
      throw Error(String(response.status));
    }
    const next = await response.json();
    setFeeds(Array.isArray(next.feeds) ? next.feeds : []);
    setShared(next.sharing === true);
    return next;
  };
  // Somebody else can read these events, so moving one asks first.
  const [shared, setShared] = useState(false);
  const [question, pose] = useState<{ text: string; yes: () => void; no?: () => void }>();
  /** A question in the look of the page. It waits for the person, and closing it is a no. */
  const inquire = (text: string) => new Promise<boolean>((done) => pose({ text, yes: () => done(true), no: () => done(false) }));
  const [outsideFailed, failOutside] = useState(false);
  async function readOutside() {
    failOutside(false);
    try {
      const known = await calendarPort({ op: "read" }, 0, cal.timeZone);
      if (known.feeds?.some((feed) => feed.zone !== cal.timeZone || Date.now() - feed.refreshed >= 900000))
        await calendarPort({ op: "refresh" }, known.revision, cal.timeZone);
    } catch (error) {
      // A 403 is for the whole account and has its own place.
      failOutside(!(error instanceof Error && error.message === "403"));
    }
  }
  const readLatest = useRef(readOutside);
  useEffect(() => { readLatest.current = readOutside; });
  const freshOutside = fresh && !!OtherCalendars && !mock;
  useEffect(() => { if (freshOutside) void readLatest.current(); }, [freshOutside]);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const media = window.matchMedia?.(phoneQuery);
    const update = () => resize(isPhone());
    media?.addEventListener("change", update);
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => {
      media?.removeEventListener("change", update);
      clearInterval(timer);
    };
  }, []);
  const first = prefs.weekStartsOn ?? 1;
  const dates = datesFor(day, mode, first);
  const {
    data,
    last,
    busy,
    save,
    message,
    tell,
    retry,
    loadFailed,
    refreshing,
    acknowledge,
    earlierError,
    dismissError,
    afterMove,
    changeEditor,
  } = useSchedule(dates[0], dates[dates.length - 1]);
  const quiet = useQuiet(useFlow());
  const quietItems = (planning: boolean) => bands(quiet.settings.rules, cal.startOfDay(dates[0]),
    cal.startOfDay(shift(dates[dates.length - 1], 1)), undefined, planning).map((span): Item => ({
      id: "quiet:" + span.start, version: 0, title: span.names.join(" · "),
      startsAtMs: span.start, endsAtMs: span.end,
    }));
  const shown = [...(data?.items ?? []), ...outside, ...quietItems(false)];
  // The newest copy of everything that is known, so that a slow or a failed read never empties the page.
  const gone = useRef(new Set<string>());
  function everything(): Item[] {
    const known = new Map<string, Item>();
    for (const item of [...rows.calendar_events.map(entry), ...rows.time_blocks.map(entry), ...(last?.items ?? [])])
      if ((known.get(item.id)?.version ?? -1) <= item.version) known.set(item.id, item);
    if (data) {
      // What was read for these days is complete for them.
      const read = new Set(data.items.map((item) => item.id));
      const [from, to] = [dates[0], dates[dates.length - 1]];
      for (const [id, item] of known)
        if (!read.has(id) && dates.some((date) => date >= from && date <= to && itemsOn(cal, date, [item]).length)) known.delete(id);
    }
    return [...known.values()].filter((item) => !gone.current.has(item.id));
  }
  const all = fresh ? [...everything(), ...outside] : [];
  const entries = new Map(dates.map((date) => [date, itemsOn(cal, date, shown)]));
  const clock = words(cal.timeZone);
  const zone = (date: string) =>
    data?.plans.find((p) => p.localDate === date)?.timezone ?? cal.timeZone;
  // The workspace supplies the complete event list, even outside the current view.
  const timeZone = cal.timeZone;
  useEffect(() => {
    const cal = calendar(timeZone);
    if (!drafts) return;
    let removed = false;
    let confirmed = false;
    for (const [key, saved] of drafts.pages) {
      if (key.startsWith("calendar:")) {
        // Old time-only sheets used item ids here. Only New Block uses a day.
        if (!validDay(key.slice("calendar:".length)) || !saved.title.trim())
          drafts.pages.delete(key);
        else if (
          rows.time_blocks.some(
            (b) =>
              b._id === saved.inline &&
              b.title === saved.title.trim() &&
              saved.fields?.date === cal.date(b.startsAtMs) &&
              saved.fields.time === cal.time(b.startsAtMs) &&
              Number(saved.fields.length) === b.durationMinutes
          )
        ) {
          drafts.pages.delete(key);
          confirmed = true;
        }
      }
      if (!key.startsWith("form:event:")) continue;
      const scope = key.slice("form:event:".length);
      const isNew = validDay(scope);
      const row = rows.calendar_events.find((r) => r._id === (isNew ? saved.inline : scope));
      if (!isNew && !row) {
        if (saved.fields?.start && saved.title.trim()) {
          let kept = false;
          if (!mock && !leftSince(uid, drafts.session)) {
            try {
              localStorage.setItem(removedKey(uid, saved.fields.start) + uuid(), JSON.stringify({ ...saved, session: drafts.session }));
              kept = true;
            } catch { /* Fall back to the original tab draft and exit warning. */ }
          }
          if (!kept) drafts.pages.set("removed:event:" + scope, saved);
        }
        drafts.pages.delete(key);
        removed = true;
      } else if (
        row &&
        row.title === saved.title.trim() &&
        saved.fields &&
        (row.startDate
          ? saved.fields.mode === "All day" &&
            saved.fields.start === row.startDate &&
            saved.fields.end === row.endDate
          : saved.fields.mode === "Timed" &&
            row.startsAtMs != null &&
            saved.fields.start === cal.date(row.startsAtMs) &&
            saved.fields.startTime === cal.time(row.startsAtMs) &&
            (row.endsAtMs == null
              ? !saved.fields.endTime
              : saved.fields.end === cal.date(row.endsAtMs) &&
                saved.fields.endTime === cal.time(row.endsAtMs)))
      ) {
        drafts.pages.delete(key);
        confirmed = true;
      } else if (!saved.title.trim() || (!isNew && saved.title === saved.base.title)) {
        drafts.pages.delete(key);
      }
    }
    drafts.flush();
    if (removed) tell("An event was removed. Open New event on its day to recover your words.");
    else if (confirmed) tell("Saved");
  }, [drafts, rows.calendar_events, rows.time_blocks, tell, timeZone, mock, uid]);

  async function begin(next: Draft) {
    const current = changeEditor();
    summarize("");
    setTiming(undefined);
    const key = "calendar:" + cal.date(next.at);
    const saved = next.item || next.task ? undefined : drafts?.pages.get(key);
    if (!saved) return edit({ ...next, key });
    // A drag can have changed the row since the workspace snapshot.
    let existing: Block | undefined;
    try {
      existing = (await client.list(uid, "time_blocks")).find((row) => row._id === saved.inline);
    } catch {
      if (current()) tell(checkFailed);
      return;
    }
    if (!current()) return;
    if (!existing && saved.base.schedule) {
      saved.inline = uuid();
      saved.base = blockBase();
      drafts?.flush();
      tell(removedDraft);
    }
    const compare =
      !!existing &&
      (saved.base.title !== existing.title || saved.base.schedule !== blockBase(existing).schedule);
    edit({ ...next, key, restored: saved.fields, id: saved.inline, existing, compare });
  }
  function blockFields(row: Block) {
    return {
      title: row.title,
      date: cal.date(row.startsAtMs),
      time: cal.time(row.startsAtMs),
      length: String(row.durationMinutes),
    };
  }
  function chooseBlock(keep: boolean) {
    if (!draft?.existing) return;
    const saved = drafts?.pages.get(draft.key);
    if (!keep) drafts?.pages.delete(draft.key);
    else if (saved) saved.base = blockBase(draft.existing);
    drafts?.flush();
    edit({
      ...draft,
      compare: false,
      restored: keep ? draft.restored : blockFields(draft.existing),
    });
    tell("");
  }
  function close() {
    if (!draft) return;
    changeEditor();
    // In the new look closing never throws words away. Only "Discard draft" does.
    if (fresh && !draft.item && !draft.task) {
      const kept = drafts?.pages.has(draft.key);
      edit(undefined);
      if (kept) tell("Your words are kept. Open it again to go on.");
      return;
    }
    const keep =
      (draft.compare || (draft.copy && drafts?.pages.has(draft.key))) &&
      !window.confirm(
        "Discard your changes? Cancel keeps a draft for the next time you open this block."
      );
    if (!keep && !draft.item && !draft.task) {
      drafts?.pages.delete(draft.key);
      drafts?.flush();
    }
    edit(undefined);
  }
  function navigate(step: number) {
    const month = day.slice(0, 7) + "-01";
    choose(
      mode === "Month"
        ? shift(month, step > 0 ? 32 : -1).slice(0, 7) + "-01"
        : shift(day, step * dates.length)
    );
  }
  // A second drag can begin before the first acknowledgement has painted.
  // Rebase only gestures on our own acknowledged version, never a sheet edit.
  const previous = useRef<{ before: Item; after: Item } | undefined>(undefined);
  // Every step made here, by the version it started from. A quick next press can still hold any of the earlier ones.
  const steps = useRef(new Map<string, Item>());
  function checkQuiet(at: number, length: number) {
    if (bands(quiet.settings.rules, at, at + length * minute).length &&
      !window.confirm("This overlaps a quiet time. Save anyway?"))
      throw new ScheduleNotice("The time is unchanged.");
  }
  const onDay = (at: number) => clock.day(cal.date(at)) + " at " + clock.time(at);
  /** The same before anything is sent. In the new look it is asked on the page. */
  async function askQuiet(at: number, length: number) {
    if (!fresh) return checkQuiet(at, length);
    if (bands(quiet.settings.rules, at, at + length * minute).length && !(await inquire("This is in a quiet time. Put it there anyway?")))
      throw new ScheduleNotice("Nothing has changed.");
  }
  function move(
    item: Item,
    at: number,
    length: number,
    drag = false,
    restoring = false,
    checkForm?: (saved: Item) => void,
    done?: () => void
  ) {
    const said = (to: number) => fresh ? splitPlace(item.title).name + ": " + onDay(to) + (duration(item) === length ? "" : ", " + (length < 60 ? "" : Math.floor(length / 60) + " h ") + (length % 60 ? (length % 60) + " min" : "")).trimEnd() + "." : undefined;
    save(
      async () => {
        offer(undefined);
        for (let next = drag && steps.current.get(item.id + " " + item.version); next; next = steps.current.get(item.id + " " + item.version)) {
          at += next.startsAtMs! - item.startsAtMs!;
          length += duration(next) - duration(item);
          item = next;
        }
        if (item.id.startsWith("feed:") || item.id.startsWith("quiet:"))
          throw new ScheduleNotice("This time stays as it is.");
        const input = moveInput(item, at, length);
        if (!restoring) await askQuiet(at, length);
        if (!mock) {
          if (item.localDate) {
            const sourceZone = zone(item.localDate);
            const target = calendar(sourceZone).date(at);
            const targetZone = data?.plans.find((p) => p.localDate === target)?.timezone;
            if (targetZone && targetZone !== sourceZone)
              throw new ScheduleNotice(
                "Can’t move this block from " +
                  sourceZone +
                  " to a day planned in " +
                  targetZone +
                  "."
              );
          }
          const { item: after } = await callToday<{ item: Item }>("move", input, chosen => {
            if (!restoring && at !== chosen) checkQuiet(chosen, length);
            at = chosen;
          }).catch(
            async (error) => {
              if (drag || restoring || reason(error) !== "stale") throw error;
              const row = (
                await client.list(uid, item.localDate ? "time_blocks" : "calendar_events")
              ).find((r) => r._id === item.id);
              if (!row || row.startsAtMs !== at || row.endsAtMs !== at + length * minute) throw error;
              return { item: { ...item, ...row, id: item.id, version: row.updatedAt } };
            }
          );
          if (after.startsAtMs !== at)
            throw new ScheduleNotice("Saved at a different time: " + clock.when(after.startsAtMs!));
          acknowledge(after);
          previous.current = { before: item, after };
          if (after.version !== item.version) steps.current.set(item.id + " " + item.version, after);
          checkForm?.(after);
          if (!restoring)
            offer({ words: said(at), restore: () => move(after, item.startsAtMs!, duration(item), fresh, true) });
          return;
        }
        const back = async (key: "calendar_events" | "time_blocks") => {
          if (!fresh) return;
          const row = (await client.list(uid, key)).find((one) => one._id === item.id);
          if (!row) return;
          const after = { ...item, startsAtMs: at, endsAtMs: input.endsAtMs, version: row.updatedAt };
          acknowledge(after);
          previous.current = { before: item, after };
          if (after.version !== item.version) steps.current.set(item.id + " " + item.version, after);
          if (!restoring) offer({ words: said(at), restore: () => move(after, item.startsAtMs!, duration(item), true, true) });
        };
        if (!item.localDate) {
          await client.update(uid, "calendar_events", item.id, {
            startsAtMs: at,
            endsAtMs: input.endsAtMs,
          });
          return back("calendar_events");
        }
        const row = rows.time_blocks.find((b) => b._id === item.id);
        if (!row) return fail("missing");
        await client.writeTimeBlock(uid, {
          action: "edit",
          id: item.id,
          version: item.version,
          title: item.title,
          kind: row.kind,
          startMinute: minutes(cal.time(at)),
          durationMinutes: length,
          startsAtMs: at,
          endsAtMs: input.endsAtMs,
        });
        return back("time_blocks");
      },
      () => {
        if (
          !drag ||
          mode === "Month" ||
          (!dates.includes(cal.date(at)) && cal.date(at + length * minute - 1) !== day)
        )
          choose(cal.date(at));
        if (!drag && !restoring) close();
        done?.();
      },
      "move",
      item.id
    );
  }
  /* ---- Only the new look uses these ---- */
  function restoring(words: string, write: () => Promise<unknown>) {
    return { words, restore: () => save(async () => { await write(); offer(undefined); }, () => {}, "event") };
  }
  /** Before a change that others see. Only events are in the address that was given to them. */
  function asking(item: Item | undefined, text: string, yes: () => void) {
    if (shared && !item?.localDate) pose({ text, yes });
    else yes();
  }
  function shiftTo(item: Item, at: number, length: number, done?: () => void) {
    const { name } = splitPlace(item.title);
    asking(item, "People who have your calendar address will see it. Move “" + name + "” to " + clock.range(at, at + length * minute) + "?",
      () => move(item, at, length, true, false, undefined, done));
  }
  async function takeOut(ids: string[]) {
    for (const id of ids) {
      await client.archive(uid, "calendar_events", id, false);
      gone.current.add(id);
    }
  }
  const sending = useRef({ key: "", id: "" });
  function put(what: Understood, title: string, done: () => void) {
    const key = JSON.stringify([title, what.day, what.startsAtMs, what.endsAtMs, what.days]);
    // The same sentence keeps its id, so a second try after a lost answer never makes a second event.
    if (sending.current.key !== key) sending.current = { key, id: uuid() };
    const { id } = sending.current;
    let date = what.day;
    save(async () => {
      offer(undefined);
      const fields = { title, startsAtMs: what.startsAtMs, endsAtMs: what.endsAtMs, startDate: what.allDay ? what.day : null, endDate: what.allDay ? shift(what.day, what.days) : null };
      if (!mock && fields.startsAtMs != null) {
        const at = await checkPlacement("event:" + id, fields.startsAtMs, fields.endsAtMs!);
        fields.endsAtMs! += at - fields.startsAtMs;
        fields.startsAtMs = at;
      } else if (!mock && fields.startDate) {
        const at = await checkDays("event:" + id, fields.startDate, fields.endDate!);
        if (at != null) { fields.startDate = cal.date(at); fields.endDate = shift(fields.startDate, what.days); }
      }
      if (fields.startsAtMs != null) await askQuiet(fields.startsAtMs, (fields.endsAtMs! - fields.startsAtMs) / minute);
      const there = (await client.list(uid, "calendar_events")).some((row) => row._id === id);
      if (!there) await createRow("calendar_events", fields, id);
      sending.current = { key: "", id: "" };
      date = fields.startDate ?? cal.date(fields.startsAtMs!);
      offer(restoring(splitPlace(title).name + " is in: " + (fields.startsAtMs == null ? clock.day(date) : onDay(fields.startsAtMs)) + ".", () => takeOut([id])));
    }, () => { if (!dates.includes(date) || mode === "Month") choose(date); done(); }, "event");
  }
  function takeAway(item: Item, done: () => void) {
    const { name } = splitPlace(item.title);
    asking(item, "People who have your calendar address will see it. Remove “" + name + "”?", () => save(async () => {
      offer(undefined);
      const at = await client.archive(uid, "calendar_events", item.id, false);
      gone.current.add(item.id);
      offer(restoring(name + " is removed.", async () => {
        await client.archive(uid, "calendar_events", item.id, true, at);
        gone.current.delete(item.id);
      }));
    }, done, "event"));
  }
  const edited = useRef<Parameters<NonNullable<EventProps["saved"]>>[0] | undefined>(undefined);
  function offerEdit() {
    const change = edited.current;
    edited.current = undefined;
    if (!change) return;
    const { before, after, ids } = change;
    const { name } = splitPlace(after.title);
    if (!before) return offer(restoring(name + (ids.length > 1 ? " is in, " + ids.length + " times." : " is in."), () => takeOut(ids)));
    offer(restoring(name + " is changed.", () => {
      const fields = { title: before.title, startsAtMs: before.startsAtMs ?? null, endsAtMs: before.endsAtMs ?? null, startDate: before.startDate ?? null, endDate: before.endDate ?? null };
      return mock ? client.update(uid, "calendar_events", after._id, fields) : editEvent(uid, after._id, after.updatedAt, fields);
    }));
  }
  function plan(task: Task, date: string, point?: number) {
    offer(undefined);
    open(false);
    const length = Math.min(720, Math.max(5, task.timeEstimate || 25));
    const after = point ?? Math.max(Date.now(), cal.at(date, "09:00"));
    const at = placement(
      cal,
      date,
      gaps(cal, date, [...(data?.items ?? []), ...outside, ...quietItems(true)]),
      length,
      Math.ceil(after / (15 * minute)) * 15 * minute
    );
    // A full day still allows a deliberate overlap. A drop uses the exact point.
    begin({ id: uuid(), at: point ?? at ?? cal.at(date, "09:00"), task, length });
  }
  const { handlers, preview } = useDrag(cal, move, plan);
  function add(date: string, at = cal.at(date, "09:00")) {
    offer(undefined);
    begin({ id: uuid(), at, length: 30 });
  }
  function submit(element: HTMLFormElement, d: Draft) {
    const form = new FormData(element);
    const date = value(form, "date"),
      time = value(form, "time"),
      length = Number(value(form, "length"));
    if (
      !validDay(date) ||
      !Number.isInteger(length) ||
      (asEvent(d.item) ? length < 1 : length < 5 || length > 720) ||
      (!d.item && !d.task && !value(form, "title"))
    ) {
      tell(invalidTime);
      return;
    }
    let at = d.at;
    try {
      if (cal.date(at) !== date || cal.time(at) !== time) at = cal.at(date, time);
    } catch {
      tell(skippedTime);
      return;
    }
    function checkTime(item: Item) {
      if (!changedDuringSave(element, form)) return;
      edit((live) => (live === d ? { ...live, item, at, length } : live));
      throw new ScheduleNotice("The earlier version was saved. Your newer time is still here.");
    }
    if (d.item) {
      const { item } = d;
      if (fresh) asking(item, "People who have your calendar address will see it. Move it to " + clock.range(at, at + length * minute) + "?", () => move(item, at, length, false, false, checkTime));
      else move(item, at, length, false, false, checkTime);
      return;
    }
    save(
      async () => {
        offer(undefined);
        const plans = await client.list(uid, "day_plans");
        if (!mock) at = await checkPlacement("block:" + d.id, at, at + length * minute);
        const local = planTime(cal, at, plans);
        if (!local.zone)
          throw new ScheduleNotice(
            "This day was planned in " +
              local.conflict +
              ". That time falls on a different day there. Choose another time."
          );
        const { startMinute } = local;
        await askQuiet(at, length);
        if (d.task && !mock) {
          const blocks = await client.list(uid, "time_blocks");
          if (
            blocks.some(
              (b) =>
                b.taskId === d.task?._id &&
                b.status !== "skipped" &&
                b.startsAtMs === at &&
                b.durationMinutes === length
            )
          )
            return;
          if (
            blocks.some((b) => b.taskId === d.task?._id && b.status !== "skipped")
          )
            return fail("stale");
          const { block } = await callToday<{ block: Item }>("block_from_task", {
            date: local.date,
            blockId: d.id,
            taskId: d.task._id,
            startMinute,
            durationMinutes: length,
          }, chosen => {
            if (at !== chosen) checkQuiet(chosen, length);
            at = chosen;
          });
          if (block.startsAtMs !== at) {
            throw new ScheduleNotice("Saved at a different time: " + clock.when(block.startsAtMs!));
          }
          checkTime(block);
          if (fresh) offer(restoring(splitPlace(d.task.title).name + " has a place: " + onDay(at) + ".", () => client.writeTimeBlock(uid, { action: "remove", id: block.id, version: block.version })));
          return;
        }
        const details = {
          title: d.task?.title ?? value(form, "title"),
          kind: d.task ? ("task" as const) : ("focus" as const),
          startMinute,
          durationMinutes: length,
          startsAtMs: at,
          endsAtMs: at + length * minute,
        };
        const read = async () =>
          (await client.list(uid, "time_blocks")).find((row) => row._id === d.id);
        const key = "calendar:" + cal.date(d.at);
        function adopt(existing?: Block, id = d.id, compare = false, copy?: Draft["copy"]) {
          const saved = drafts?.pages.get(key);
          if (!compare && copy !== "offer" && saved?.inline === d.id) {
            saved.inline = id;
            saved.base = blockBase(existing);
            drafts?.flush();
          }
          const restored = Object.fromEntries(new FormData(element)) as Record<string, string>;
          edit((live) => (live === d ? { ...live, existing, id, compare, restored, copy } : live));
        }
        const row = await verifyDraft(
          async () => {
            if (!d.existing)
              return client.writeTimeBlock(uid, {
                action: "create",
                id: d.id,
                localDate: local.date,
                taskId: d.task?._id,
                ...details,
              });
            let version = d.existing.updatedAt;
            if (local.date !== d.existing.localDate && !mock) {
              const { item } = await callToday<{ item: Item }>("move", {
                kind: "block",
                id: d.id,
                version,
                startsAtMs: at,
                endsAtMs: details.endsAtMs,
              });
              version = item.version;
              if (item.startsAtMs !== at)
                throw new ScheduleNotice(
                  "Saved at a different time: " + clock.when(item.startsAtMs!)
                );
            }
            return client.writeTimeBlock(uid, { action: "edit", id: d.id, version, ...details });
          },
          read,
          { ...details, localDate: local.date },
          d.existing?.updatedAt,
          uid,
          d.id,
          () => adopt(undefined, uuid()),
          (current) => {
            adopt(current, d.id, !!d.existing, d.existing ? undefined : "offer");
            return d.existing
              ? "This changed in another tab"
              : "The block was already saved as “" +
                  current.title +
                  "” at " +
                  clock.when(current.startsAtMs) +
                  ". Save again to apply your changes to that block.";
          }
        );
        if (d.existing) acknowledge({ ...row, id: row._id, version: row.updatedAt });
        if (!d.task) await confirmDraft(drafts, key, d.id, element, form, async () => adopt(row));
        if (fresh && !d.existing) offer(restoring(splitPlace(row.title).name + " is in: " + onDay(at) + ".", () => client.writeTimeBlock(uid, { action: "remove", id: row._id, version: row.updatedAt })));
      },
      () => {
        choose(cal.date(at));
        close();
      }
    );
  }
  function render(item: Item, compact = false) {
    const at = item.startsAtMs;
    if (item.id.startsWith("quiet:"))
      return <div className="h-full overflow-hidden rounded-lg bg-muted p-2 text-[17px]">
        Quiet · <bdi>{item.title}</bdi> · {clock.range(item.startsAtMs!, item.endsAtMs!)}
      </div>;
    if (item.id.startsWith("feed:"))
      return (
        <div className="h-full overflow-hidden rounded-lg bg-muted p-2 text-[17px]">
          Fixed · <bdi>{item.title}</bdi>
          {item.startsAtMs == null
            ? " · All day"
            : " · " + clock.range(item.startsAtMs, item.endsAtMs!)}
        </div>
      );
    const eventRow = asEvent(item);
    const label =
      at == null ? "All day" : clock.time(at) + " to " + clock.time(at + duration(item) * minute);
    if (at == null)
      return (
        <Button className="text" onClick={() => eventRow && openEvent(eventRow)}>
          All day · {item.title}
        </Button>
      );
    const show = (details = false) => {
      // A click can land before the move response or its React render.
      afterMove(item.id, () => {
        const last = previous.current?.after;
        const fresh = last?.id === item.id && last.version > item.version ? last : item;
        if (details) return openEvent(asEvent(fresh));
        begin({ id: uuid(), at: fresh.startsAtMs!, item: fresh, length: duration(fresh) });
      });
    };
    return (
      <div data-move-id={item.id} className="cal-item" data-compact={compact}>
        <Button
          className="text cal-move"
          title={item.title + " · " + label}
          aria-label={item.localDate ? "Open " + item.title + " in Plan" : "Edit " + item.title}
          {...handlers({ item }, () => (item.localDate ? go("plan", item.localDate) : show(true)))}
        >
          <bdi>{item.title}</bdi>
          <span className={compact ? "sr-only" : ""}>
            {label}
            {item.status ? " · " + item.status : ""}
          </span>
        </Button>
        {mode !== "3 days" && mode !== "Month" && mode !== "List" && (
          <Button
            className="quiet-button cal-grip"
            aria-label={"Move " + item.title}
            {...handlers({ item, handle: true }, show)}
          >
            ⠿
          </Button>
        )}
        <Button
          className="quiet-button cal-pull"
          title={
            mode === "List" || mode === "Month" ? "Move to another day" : "Move or change length"
          }
          aria-label={"Move or change length of " + item.title}
          {...handlers({ item, resize: true, handle: mode === "3 days" }, show)}
        >
          ↕
        </Button>
      </div>
    );
  }
  const panel = (
    <>
      {data?.tasks.length ? (
        <p>
          {phone ? "Choose a task to see a free time." : "Drag a task onto a day or choose one."}
        </p>
      ) : null}
      {data?.tasks.map((task) => (
        <Button className="cal-task" key={task._id} {...handlers({ task }, () => plan(task, day))}>
          <bdi>{task.title}</bdi>
          <span>
            {task.timeEstimate
              ? task.timeEstimate + " min"
              : task.dueAt
                ? clock.due(task.dueAt, task.dueOn)
                : "25 min"}
          </span>
        </Button>
      ))}
      {data?.tasks.length ? (
        <Button className="link" onClick={() => plan(data.tasks[0], day)}>
          Find a place for one
        </Button>
      ) : (
        <>
          <p>All your open tasks have a place.</p>
          <To screen="tasks">View tasks</To>
        </>
      )}
    </>
  );
  const heading = new Intl.DateTimeFormat("en-GB", {
    month: phone ? "short" : "long",
    ...(mode === "Month" ? { year: "numeric" } : { day: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(day));
  const editingEvent = asEvent(draft?.item);
  const proposed = timing ?? (draft && !draft.restored ? draft : undefined);
  const overlap = proposed && draft && overlapHint(cal, fresh ? plainNames(all) : [...(data?.items ?? []), ...outside], draft.item?.id ?? draft.id,
    proposed.at, proposed.at + proposed.length * minute);
  const emptyList = mode === "List" && !dates.some((date) => entries.get(date)?.length);
  function changeView(next: Mode) {
    setView(next);
    try {
      localStorage.setItem(storage, next);
    } catch {
      /* Device storage may be off. */
    }
  }
  const selected = new Date(day + "T12:00:00");
  const retryLoad = loadFailed && (
    <div role="alert">
      Couldn’t load the calendar. <Button onClick={retry}>Try again</Button>
    </div>
  );
  function typed(form: HTMLFormElement, draft: Draft & { key: string }) {
    const fields = new FormData(form);
    // Keep edits across workspace navigation, using the account's existing tab store.
    const title = String(fields.get("title") ?? "");
    const date = value(fields, "date"),
      time = value(fields, "time"),
      length = value(fields, "length");
    if (!draft.item && !draft.task && drafts) {
      if (!title.trim()) drafts.pages.delete(draft.key);
      else
        drafts.pages.set(draft.key, {
          title,
          body: "",
          inline: draft.id,
          // An offer is not consent to edit the other tab's row.
          base: blockBase(draft.copy === "offer" ? undefined : draft.existing),
          fields: { title, date, time, length },
        });
      drafts.flush();
    }
    try {
      const at = cal.at(value(fields, "date"), value(fields, "time"));
      setTiming({ at, length: Number(length) });
      summarize(clock.range(at, at + Number(length) * minute));
    } catch {
      setTiming(undefined);
      summarize("Choose a valid time.");
    }
  }
  const forms = (
    <>
      {event !== undefined && (
        <EventEditor
          items={fresh ? plainNames(all) : (data?.items ?? [])}
          {...{ message, busy, acknowledge, tell }}
          save={(write, finish) =>
            save(
              !(fresh && shared && event.event) ? write : async () => {
                if (!(await inquire("People who have your calendar address will see this change. Save it?"))) throw new ScheduleNotice("Nothing is saved yet. Your words are still here.");
                return write();
              },
              () => {
                offer(undefined);
                finish();
                if (fresh) offerEdit();
              },
              "event"
            )
          }
          day={fresh && validDay(event.scope.slice("event:".length)) ? event.scope.slice("event:".length) : day}
          {...(fresh && { ask: inquire, saved: (change) => { edited.current = change; }, removeIt: () => { const item = all.find((one) => one.id === event.event?._id); if (item) takeAway(item, () => openEvent(undefined)); } })}
          {...event}
          close={() => openEvent(undefined)}
        />
      )}
      {draft && (
        <Sheet
          label={
            draft.item
              ? "Move or change length"
              : draft.task
                ? "A place for this task"
                : "Add block"
          }
          close={close}
        >
          {retryLoad}
          {draft.compare && draft.existing && draft.restored ? (
            <DraftComparison
              saved={{
                title: draft.existing.title,
                times: Object.values(blockFields(draft.existing)).slice(1).map(clock.wall).join(" · "),
              }}
              title={draft.restored.title}
              times={[draft.restored.date, clock.wall(draft.restored.time), draft.restored.length].join(" · ")}
              keep={() => chooseBlock(true)}
              useSaved={() => chooseBlock(false)}
            />
          ) : (
            <HelpBeforeSave><form
              onInvalid={(ev) => {
                if ((ev.target as HTMLInputElement).name !== "title") {
                  ev.preventDefault();
                  tell(invalidTime);
                }
              }}
              onChange={(e) => typed(e.currentTarget, draft)}
              onSubmit={(e) => {
                e.preventDefault();
                submit(e.currentTarget, draft);
              }}
            >
              {draft.restored && !draft.existing && !message && (
                <p>Restored unsaved changes. Check the time before saving.</p>
              )}
              {fresh && draft.restored && !draft.item && !draft.task && (
                <Button onClick={() => {
                  drafts?.pages.delete(draft.key);
                  drafts?.flush();
                  changeEditor();
                  edit(undefined);
                }}>Discard draft</Button>
              )}
              {draft.item || draft.task ? (
                <>
                  {fresh ? <h3 className="look-title" dir="auto">{splitPlace(draft.item?.title ?? draft.task?.title ?? "").name}</h3> : <strong>{draft.item?.title ?? draft.task?.title}</strong>}
                  <p>{summary || clock.range(draft.at, draft.at + draft.length * minute)}</p>
                </>
              ) : fresh ? (
                <Spoken><TextField name="title" label="What is it" required defaultValue={draft.restored?.title} /></Spoken>
              ) : (
                <Spoken><Field name="title" label="Title" required defaultValue={draft.restored?.title} /></Spoken>
              )}
              {fresh ? (
                <WhenFields key={draft.id} day={draft.restored?.date ?? cal.date(draft.at)} time={draft.restored?.time ?? cal.time(draft.at)} length={String(draft.restored?.length ?? draft.length)}
                  least={editingEvent ? 1 : 5} most={editingEvent ? undefined : 720} now={today} weekStart={first} changed={(form) => typed(form, draft)} />
              ) : <><Field
                name="date"
                type="date"
                label="Day"
                required
                defaultValue={draft.restored?.date ?? cal.date(draft.at)}
              />
              <Field
                name="time"
                type="time"
                label={"Start (" + cal.timeZone + ")"}
                required
                defaultValue={draft.restored?.time ?? cal.time(draft.at)}
              />
              <Field
                name="length"
                type="number"
                label="Minutes"
                required
                min={editingEvent ? 1 : 5}
                max={editingEvent ? undefined : 720}
                defaultValue={draft.restored?.length ?? draft.length}
              /></>}
              {proposed && cal.time(proposed.at) === "00:00" &&
                <p>00:00 is midnight. Did you mean 12:00?</p>}
              {overlap && <output dir="auto">{overlap}</output>}
              {message && <p role="alert">{message}</p>}
              {fresh ? <Lit type="submit" busy={busy}>{draft.task ? "Yes, put it there" : "Save"}</Lit> : <Button disabled={busy} type="submit" className="primary">
                {draft.task ? "Yes, schedule it" : "Save"}
              </Button>}
              {draft.copy === "offer" && (
                <SeparateSave
                  busy={busy}
                  choose={() => {
                    const id = uuid();
                    const saved = drafts?.pages.get(draft.key);
                    if (saved && drafts) {
                      saved.inline = id;
                      saved.base = blockBase();
                      drafts.flush();
                    }
                    edit({ ...draft, existing: undefined, id, copy: "separate" });
                    tell("");
                  }}
                />
              )}
              {draft.item?.localDate && (
                <Button onClick={() => go("plan", draft.item?.localDate)}>Open in Plan</Button>
              )}
              {editingEvent && !fresh && (
                <Button
                  onClick={() => {
                    edit(undefined);
                    openEvent(editingEvent);
                  }}
                >
                  Edit event
                </Button>
              )}
              {!draft.task && !draft.item && <To screen="plan" id={day} />}
            </form></HelpBeforeSave>
          )}
        </Sheet>
      )}
    </>
  );
  if (fresh && Look) return (
    <Suspense fallback={<output className="cal-opening">Opening your calendar…</output>}>
      <Look {...{ uid, cal, mode, phone, day, today, now, dates, first, busy, choose, tasks: data?.tasks ?? last?.tasks, earlier: earlierError, dismissEarlier: dismissError, failed: loadFailed, outsideFailed }}
        items={all} quiet={quietItems(false)} ready={!!data} message={message === "Saved" ? (undo?.words ?? "Saved.") : message} undo={undo?.restore}
        hush={() => { offer(undefined); tell(""); }} retry={() => { retry(); if (freshOutside) void readOutside(); }} view={changeView} step={navigate}
        event={(item, on, at, draft) => openEvent(item ? asEvent(item) : null, on, { at, ...draft })} block={(date) => add(date)}
        exact={(item) => begin({ id: uuid(), at: item.startsAtMs!, item, length: duration(item) })} plan={plan} openPlan={(item) => go("plan", item.localDate)}
        move={shiftTo} put={put} remove={takeAway} sourceOf={(item) => feeds.find((feed) => feed.id === item.id.split(":")[1])?.name} editing={event !== undefined || !!draft}
        others={OtherCalendars && !mock ? () => (
          <Suspense fallback={<output>Opening your calendars…</output>}>
            <OtherCalendars key={uid} uid={uid} cal={cal} day={day} items={plainNames(all)} port={calendarPort} opened />
          </Suspense>
        ) : undefined}>
        {forms}
        {question && <Sheet label="One question" close={() => { pose(undefined); question.no?.(); }}>
          <p dir="auto">{question.text}</p>
          <div className="cal-do"><Lit size="small" onClick={() => { pose(undefined); question.yes(); }}>Yes</Lit><Quiet onClick={() => { pose(undefined); question.no?.(); }}>No, leave it</Quiet></div>
        </Sheet>}
      </Look>
    </Suspense>
  );
  return (
    <fieldset className="cal" data-view={mode} aria-busy={busy || refreshing}>
      <div className="cal-main">
        <QuietTimes dates={dates} />
        <div className="cal-tools">
          <h2>
            <Popover open={picker} onOpenChange={pick}>
              <PopoverTrigger asChild>
                <Button className="quiet-button cal-heading">
                  {heading}
                  <ChevronDown />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto p-0">
                <Calendar
                  className="cal-picker"
                  mode="single"
                  required
                  autoFocus
                  selected={selected}
                  defaultMonth={selected}
                  weekStartsOn={first}
                  onSelect={(date: Date) => {
                    choose(
                      iso(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())))
                    );
                    pick(false);
                  }}
                />
              </PopoverContent>
            </Popover>
          </h2>
          <Button className="quiet-button" aria-label="Previous" onClick={() => navigate(-1)}>
            <ChevronLeft />
          </Button>
          <Button className="quiet-button" aria-label="Next" onClick={() => navigate(1)}>
            <ChevronRight />
          </Button>
          <Button onClick={() => choose(today)}>Today</Button>
          <ButtonGroup className="cal-views" aria-label="Calendar view">
            {views
              .filter((v) => !phone || v !== "Week")
              .map((v) => (
                <Button
                  key={v}
                  className="quiet-button"
                  aria-pressed={mode === v}
                  onClick={() => changeView(v)}
                >
                  {v}
                </Button>
              ))}
          </ButtonGroup>
          <Popover open={creating} onOpenChange={create}>
            <PopoverTrigger asChild>
              <Button ref={newButton} className="primary">
                <Plus />
                New
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-auto gap-2 p-2">
              <Button
                onClick={() => {
                  newButton.current?.focus();
                  create(false);
                  add(day);
                }}
              >
                Block
              </Button>
              <Button
                aria-label="Add event"
                onClick={() => {
                  newButton.current?.focus();
                  create(false);
                  openEvent(null);
                }}
              >
                Event
              </Button>
            </PopoverContent>
          </Popover>
          {phone && (
            <Button className="cal-unplanned" onClick={() => open(true)}>
              Not planned yet
            </Button>
          )}
        </div>
        {OtherCalendars && !mock && !openedCalendars && (
          <Button aria-expanded={false} onClick={() => openCalendars(true)}>
            My other calendars
          </Button>
        )}
        {OtherCalendars && !mock && openedCalendars && (
          <Suspense fallback={<output>Opening calendars…</output>}>
            <OtherCalendars
              key={uid}
              uid={uid}
              cal={cal}
              day={day}
              items={[...(data?.items ?? []), ...outside]}
              port={calendarPort}
            />
          </Suspense>
        )}
        {!draft && retryLoad}
        {earlierError && !draft && event === undefined && (
          <div role="alert">
            Earlier change: {earlierError} <Button onClick={dismissError}>Dismiss</Button>
          </div>
        )}
        {message && !draft && event === undefined && (
          <div className="cal-feedback">
            <output>{message}</output>
            {undo && (
              <Button disabled={busy} onClick={undo.restore}>
                Undo
              </Button>
            )}
          </div>
        )}
        {preview && <output className="cal-preview">{preview}</output>}
        {!data && !message && !loadFailed && <output>Loading…</output>}
        {data && mode === "Month" && (
          <Suspense fallback={<output>Loading month…</output>}>
            <Month day={day} today={today} first={first} entries={entries} choose={choose} />
          </Suspense>
        )}
        {data && mode !== "List" && mode !== "Month" && (
          <Timeline
            key={mode + day}
            more={(date) => {
              choose(date);
              setView("List");
            }}
            {...{ entries, cal, day, today, now, choose, add, render }}
          />
        )}
        {data &&
          (mode === "List" || mode === "Month") &&
          (mode === "List" ? (emptyList ? [day] : dates) : [day]).map((date) => (
            <div className="cal-list" key={date} data-drop={date}>
              <div className="line">
                <h3>{clock.day(date)}</h3>
                <Button className="link" onClick={() => add(date)}>
                  Add block
                </Button>
              </div>
              {entries.get(date)?.length ? (
                entries.get(date)?.map((i) => <div key={i.id}>{render(i)}</div>)
              ) : mode === "List" && !emptyList ? null : (
                <Empty>No plans yet.</Empty>
              )}
            </div>
          ))}
      </div>
      {!phone && data && (
        <aside className="cal-side">
          <h2>Not planned yet</h2>
          {panel}
        </aside>
      )}
      {sheet && (
        <Sheet label="Not planned yet" close={() => open(false)}>
          {panel}
        </Sheet>
      )}
      {forms}
    </fieldset>
  );
}
