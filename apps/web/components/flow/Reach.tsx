import { useQuiet } from "@/lib/quiet-store";
import { bands } from "@/lib/quiet";
import { QuietTimes } from "./Quiet";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { deviceZone, presentZone } from "@/lib/ai/now";
import { fail, ulid } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { callFlow, openPerson } from "@/lib/insforge/flow/operations";
import { words } from "@/lib/time/words";
import {
  askPush,
  checkPush,
  type PushProblem,
  pushProblem,
  pushWords,
  stopPush,
  subscribePush,
} from "@/lib/reach/browser";
import type { ReachItem, ReachKind, ReachSettings } from "@/lib/reach/types";
import { saidByCard } from "../parts/agent-next/Door";
import type { Screen } from "./routes";
import { Button, Empty, Field, Form, Select, useFlow, value } from "./ui";

type Cal = ReturnType<typeof useFlow>["cal"];
type Reach = { items: ReachItem[]; settings: ReachSettings };
const said: Record<ReachKind, { from: string; open: string; screen: Screen; later: number }> = {
  morning: { from: "Morning plan", open: "See my plan", screen: "plan", later: 60 },
  start: { from: "Time to start", open: "Start", screen: "tracking", later: 10 },
  evening: { from: "Evening wrap-up", open: "Write a line", screen: "daily", later: 60 },
  task: { from: "Task reminder", open: "Open task", screen: "tasks", later: 60 },
  job: { from: "From a job", open: "Open jobs", screen: "jobs", later: 60 },
};

const about = (item: ReachItem): (typeof said)[ReachKind] => saidByCard(item)
  ? { from: "From your agents", open: "Open agents", screen: "agentMap", later: 60 } : said[item.kind];
const dropPush = (push: PushSubscriptionJSON) => callFlow("reach", "unsubscribe", { ...push });

/** The coach's messages. Looks again every minute, on return to the page, and when a browser message comes in. */
// Reminder batches use the shared daily ledger with their own id as the target.
const reminderBatch = (item: ReachItem) => item.kind === "job" && item.id === item.targetId;
function useReach(today = false) {
  const { mock, cal } = useFlow();
  const [reach, setReach] = useState<Reach>();
  const [lost, setLost] = useState(false);
  /** This browser gets the messages of the signed-in person. */
  const [here, setHere] = useState(false);
  const turn = useRef(0);
  const zone = presentZone(cal.timeZone) ?? cal.timeZone;
  const load = useCallback(async () => {
    const mine = ++turn.current;
    const person = openPerson();
    try {
      const [{ items }, first] = await Promise.all([
        callFlow<{ items: ReachItem[] }>("reach", "inbox"),
        callFlow<{ settings: ReachSettings }>("reach", "settings"),
      ]);
      let { settings } = first;
      // The coach keeps the same clock as the screen.
      if (settings.timezone !== zone)
        ({ settings } = await callFlow<{ settings: ReachSettings }>("reach", "settings", {
          change: { timezone: zone },
        }, undefined, undefined, person));
      if (mine !== turn.current) return;
      if (ScheduledReminders && (!Array.isArray(items) || items.some(item => !item || !Object.hasOwn(said, item.kind))))
        return fail("unavailable");
      // Keep the original error boundary for malformed inboxes when the part is off.
      const visible = Array.isArray(items) && !(today && ScheduledReminders)
        ? items.filter(item => !item || !reminderBatch(item))
        : items;
      setReach({ items: today && Array.isArray(visible) ? visible.filter((item) => !item || !saidByCard(item)) : visible, settings });
      setLost(false);
    } catch {
      if (mine === turn.current) setLost(true);
    }
    // Someone else may have used this browser before. Then it stops getting their messages.
    const ours = await checkPush(
      async (endpoint) =>
        (await callFlow<{ here: boolean }>("reach", "settings", { endpoint })).here === true,
      dropPush
    ).catch(() => null);
    if (ours !== null && mine === turn.current) setHere(ours);
  }, [zone, today]);
  useEffect(() => {
    if (mock) return;
    void load();
    const look = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = setInterval(look, 60_000);
    const worker = navigator.serviceWorker;
    document.addEventListener("visibilitychange", look);
    worker?.addEventListener("message", look);
    return () => {
      turn.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      worker?.removeEventListener("message", look);
    };
  }, [mock, load]);
  return { reach, lost, load, here };
}

/** One tap: quiet until tomorrow, or back again. */
function Pause({ settings, done }: { settings: ReachSettings; done: () => void }) {
  const { run, cal, day } = useFlow();
  const paused = (settings.pausedUntil ?? 0) > Date.now();
  const set = (pausedUntil: number | null) =>
    run(() => callFlow("reach", "settings", { change: { pausedUntil } }), done);
  return paused ? (
    <div className="line">
      <p className="quiet grow">The coach is quiet until tomorrow.</p>
      <Button onClick={() => set(null)}>Resume</Button>
    </div>
  ) : (
    <Button className="reach-pause" onClick={() => set(cal.startOfDay(shift(day, 1)))}>
      Pause for today
    </Button>
  );
}

// The inbox supplies the sent sentence, not the scheduled entries. A time inside
// it may be part of a title. Format only structured timestamps such as sentAt.
function CoachBody({ item }: { item: ReachItem }) {
  return <p dir="auto" className="reach-said">{item.body}</p>;
}

export function CoachMessage({
  item,
  answer,
}: {
  item: ReachItem;
  answer: (action: "open" | "snooze" | "skip") => void;
}) {
  const { cal } = useFlow();
  const { from, open, later } = about(item);
  const clock = item.kind === "morning" || item.kind === "start" ? "" : words(cal.timeZone).time(item.sentAt);
  return (
    <>
      <div className="line">
        <h2 className="eyebrow">{from}</h2>
        <small>
          <time dateTime={new Date(item.sentAt).toISOString()}>{clock}</time>
        </small>
      </div>
      <CoachBody item={item} />
      <div className="line">
        <Button className="primary" onClick={() => answer("open")}>
          {open}
        </Button>
        <Button onClick={() => answer("snooze")}>
          {later === 10 ? "In 10 minutes" : "In an hour"}
        </Button>
        <Button onClick={() => answer("skip")}>Skip this one</Button>
      </div>
    </>
  );
}

type ClockItem = ReachItem & {
  endsAtMs?: number;
  startsAtMs?: number;
  startDueMs?: number;
  blockStatus?: string;
  blockGone?: boolean;
};

/** A start card stays only while its block is still the one that was named and still running. */
export function startStillOpen(item: ReachItem, now: number): boolean {
  if (item.kind !== "start") return true;
  const clock = item as ClockItem;
  if (clock.blockGone === true) return false;
  if (clock.blockStatus === "done" || clock.blockStatus === "skipped") return false;
  if (typeof clock.startsAtMs === "number" && typeof clock.startDueMs === "number" && clock.startsAtMs !== clock.startDueMs)
    return false;
  if (typeof clock.endsAtMs === "number" && clock.endsAtMs <= now) return false;
  return true;
}

/**
 * An evening wrap-up belongs to its own evening: not before its hour, never in a morning, and not on another day.
 * `eveningAt` is the person's evening as it is set now. It can be later than when the message came.
 */
function eveningStands(item: ReachItem, now: number, cal: Cal, eveningAt = "12:00") {
  if (item.kind !== "evening") return true;
  const time = cal.time(now);
  return cal.date(item.sentAt) === cal.date(now) && item.sentAt <= now && time >= "12:00" && time >= eveningAt;
}

/**
 * Both lists from one now: the waiting card, and everything else as history.
 * A message waits for 18 hours at most. Older ones only stay in the list.
 */
export function reachFocus(items: ReachItem[], now: number, cal: Cal, eveningAt?: string) {
  const waiting = items.find(
    (i) => i.state === "sent" && i.sentAt > now - 18 * 3600_000 && startStillOpen(i, now) && eveningStands(i, now, cal, eveningAt),
  );
  return { waiting, earlier: items.filter((i) => i !== waiting) };
}

/** One message at a time, so it stays calm. */
function Newest({
  reach,
  load,
  now: given,
}: {
  reach?: Reach;
  load: () => void;
  now?: number;
}) {
  const { run, go, cal } = useFlow();
  const [, setTick] = useState(0);
  const now = given ?? Date.now();
  const item = reach ? reachFocus(reach.items, now, cal, reach.settings.eveningAt).waiting : undefined;
  const ends = item?.kind === "start" ? (item as ClockItem).endsAtMs : undefined;
  useEffect(() => {
    if (typeof ends !== "number") return;
    const wait = ends - Date.now();
    if (wait <= 0) {
      setTick((n) => n + 1);
      return;
    }
    const timer = setTimeout(() => setTick((n) => n + 1), wait + 20);
    return () => clearTimeout(timer);
  }, [ends]);
  const quiet = useQuiet(useFlow());
  if (item && ((!quiet.ready && !quiet.error) || bands(quiet.settings.rules, now, now+1, item.kind === "morning" ? "Morning message" : "Reminders").length)) return null;
  const paused = (reach?.settings.pausedUntil ?? 0) > now;
  return (
    // The box is always there, so a screen reader hears a message that arrives later.
    <div className="reach" aria-live="polite" data-loaded={reach ? "" : undefined}>
      {reach && (item || paused) && (
        <section className="reach-card">
          {item && reminderBatch(item) ? <>
            <CoachBody item={item} />
            <Button onClick={() => go("notifications")}>My reminders</Button>
          </> : item && (
            <CoachMessage
              item={item}
              answer={(action) =>
                run(
                  () =>
                    callFlow("reach", "answer", {
                      id: item.id,
                      action,
                      ...(action === "snooze" && { minutes: about(item).later }),
                    }),
                  () => {
                    if (action === "open")
                      go(about(item).screen, (!saidByCard(item) && ["start", "job", "task"].includes(item.kind) && item.targetId) || undefined);
                    else load();
                  }
                )
              }
            />
          )}
          <Pause settings={reach.settings} done={load} />
        </section>
      )}
    </div>
  );
}

export function Reminders() {
  const flow = useFlow();
  const { rows, answers, answer, cal, day, go } = flow;
  const quiet = useQuiet(flow);
  const now = Date.now();
  const pauses = bands(quiet.settings.rules, now - 86400000, now + 1, "Reminders");
  const muted = (!quiet.ready && !quiet.error) || pauses.some(span => span.end > now) ||
    (flow.screen === "today" && pauses.length > 0);
  const { reach, lost, load } = useReach(true);
  // The coach says a reminder's words when the time comes. Do not say them twice on one screen.
  const shown = reachFocus(reach?.items ?? [], Date.now(), cal, reach?.settings.eveningAt).waiting?.body;
  return (
    <>
      {flow.screen === "today" && <QuietTimes />}
      {ScheduledReminders && lost && (
        <div role="alert" className="line">
          <span className="grow">Could not show the messages. The rest is here.</span>
          <Button onClick={() => void load()}>Try again</Button>
        </div>
      )}
      <Newest reach={reach} load={load} />
      {!muted && rows.nags.map((n) => {
        const phrase = n.phrases?.find((p) => p.status === "accepted");
        if (!n.enabled || !phrase || (answers[n._id]?.until ?? 0) > Date.now()) return null;
        if (shown?.startsWith(phrase.text)) return null;
        return (
          <section key={n._id}>
            <p dir="auto">{phrase.text}</p>
            <div className="line">
              <Button
                onClick={() => {
                  answer(n._id, { answer: "now", until: cal.at(shift(day, 1)) });
                  go("tracking");
                }}
              >
                Do now
              </Button>
              <Button
                onClick={() => answer(n._id, { answer: "snooze", until: Date.now() + 600000 })}
              >
                In 10 minutes
              </Button>
              <Button
                onClick={() => answer(n._id, { answer: "notToday", until: cal.at(shift(day, 1)) })}
              >
                Not today
              </Button>
            </div>
          </section>
        );
      })}
    </>
  );
}
export function Nags() {
  const { rows, run, create, remove, update } = useFlow();
  return (
    <>
      <Form
        clear
        label="Review phrase"
        submit={(d) => {
          const text = value(d, "phrase");
          if (!text || /\p{Extended_Pictographic}/u.test(text)) return fail("validation");
          return create("nags", {
            label: value(d, "label"),
            enabled: false,
            phrases: [{ id: `phr_${ulid()}`, text, source: "user", status: "proposed" }],
          });
        }}
      >
        <Field required name="label" maxLength={60} label="Label" />
        <Field
          required
          name="phrase"
          label="Your words, without emoji"
        />
      </Form>
      <Reminders />
      {Medicine && <MedicineSection />}
      {!rows.nags.length && <Empty />}
      {rows.nags.map((n) => (
        <section key={n._id}>
          <h2 dir="auto">{n.label}</h2>
          {n.phrases?.map((p) => (
            <div key={p.id}>
              <p dir="auto">{p.text}</p>
              {p.status === "proposed" && (
                <Button
                  onClick={() =>
                    run(() =>
                      update("nags", n._id, {
                        phrases: n.phrases?.map((x) =>
                          x.id === p.id ? { ...x, status: "accepted" } : x
                        ),
                      })
                    )
                  }
                >
                  Accept wording
                </Button>
              )}
            </div>
          ))}
          <div className="line">
            <Button
              disabled={!n.phrases?.some((p) => p.status === "accepted")}
              onClick={() => run(() => update("nags", n._id, { enabled: !n.enabled }))}
            >
              {n.enabled ? "Pause" : "Enable"}
            </Button>
            <Button onClick={() => run(() => remove("nags", n._id))}>Remove</Button>
          </div>
        </section>
      ))}
    </>
  );
}
const states: Record<ReachItem["state"], string> = {
  sent: "New",
  snoozed: "Comes back",
  opened: "Opened",
  skipped: "Skipped",
};

export function BrowserMessages({
  settings,
  here,
  load,
}: {
  settings: ReachSettings;
  here: boolean;
  load: () => void;
}) {
  const { run } = useFlow();
  const [problem, setProblem] = useState<PushProblem | null>(null);
  const { pushKey } = settings;
  useEffect(() => setProblem(pushProblem(pushKey)), [pushKey]);
  const on = here && settings.browserOn;
  return (
    <section>
      <h2>Messages from this browser</h2>
      <p>
        {on
          ? "On. The coach can reach you here when Tempo is closed."
          : "Off. Turn this on to hear from the coach when Tempo is closed."}
      </p>
      {problem && <p className="quiet">{pushWords[problem]}</p>}
      {on ? (
        <Button onClick={() => run(() => stopPush(dropPush), load)}>Turn off here</Button>
      ) : (
        (!problem || problem === "failed") &&
        pushKey && (
          <Button
            onClick={async () => {
              const person = openPerson();
              const refused = await askPush(pushKey);
              setProblem(refused);
              if (refused) return;
              run(
                async () =>
                  setProblem(
                    await subscribePush(pushKey, (push) => callFlow("reach", "subscribe", { ...push }, undefined, undefined, person))
                  ),
                load
              );
            }}
          >
            Turn on here
          </Button>
        )
      )}
    </section>
  );
}

function CoachSettings({ settings, load }: { settings: ReachSettings; load: () => void }) {
  const { prefs, preferences } = useFlow();
  const wanted = prefs.inAppNotifications !== false;
  return (
    <section>
      <h2>When the coach writes first</h2>
      <p id="reach-hint">
        A morning plan, a nudge when a block starts and an evening wrap-up. Keep the morning and
        evening outside your quiet hours.
      </p>
      {settings.slowed && (
        <p className="quiet">
          You get fewer messages for now. Open one, and the usual pace comes back.
        </p>
      )}
      <Pause settings={settings} done={load} />
      <Form
        className="reach-times"
        after={load}
        submit={async (d) => {
          const person = openPerson();
          await callFlow("reach", "settings", {
            change: {
              morningAt: value(d, "morningAt"),
              eveningAt: value(d, "eveningAt"),
              quietFrom: value(d, "quietFrom"),
              quietTo: value(d, "quietTo"),
              maxPerDay: Number(value(d, "maxPerDay")),
            },
          });
          if (d.has("app") === wanted) return;
          // A first row of preferences takes the zone this browser was seen in, so the screens keep their clock.
          if (!prefs.timeZone) await callFlow("reach", "seen", { timeZone: deviceZone() }, undefined, undefined, person);
          await preferences({ inAppNotifications: d.has("app") });
        }}
      >
        <label>
          <input type="checkbox" name="app" defaultChecked={wanted} />
          Let the coach write first
        </label>
        <fieldset className="reach-grid" aria-describedby="reach-hint">
          <Field required type="time" name="morningAt" label="Morning plan" defaultValue={settings.morningAt} />
          <Field required type="time" name="eveningAt" label="Evening wrap-up" defaultValue={settings.eveningAt} />
          <Field required type="time" name="quietFrom" label="Quiet from" defaultValue={settings.quietFrom} />
          <Field required type="time" name="quietTo" label="Quiet until" defaultValue={settings.quietTo} />
          <Select
            name="maxPerDay"
            label="At most in a day"
            items={{ 1: "1 message", 2: "2 messages", 3: "3 messages", 4: "4 messages", 5: "5 messages" }}
            defaultValue={settings.maxPerDay}
          />
        </fieldset>
      </Form>
      <p className="quiet">
        Times are in <bdi dir="ltr">{settings.timezone}</bdi>.
      </p>
    </section>
  );
}

const ScheduledReminders = process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS === "1"
  ? lazy(() => import("../parts/reminders/Reminders"))
  : null;
const Medicine = process.env.NEXT_PUBLIC_TEMPO_PART_MEDTIMES === "1"
  ? lazy(() => import("../parts/medtimes/Medicine"))
  : null;

function MedicineSection() {
  const { uid, mock, account, prefs } = useFlow();
  if (!Medicine || mock || !uid || account?.access?.isAgent) return null;
  return (
    <Suspense key={uid} fallback={<output>Loading medicine reminders…</output>}>
      <div dir={prefs.locale === "he" ? "rtl" : "ltr"} className="[&_input[data-slot=input]]:mx-0!">
        <Medicine />
      </div>
    </Suspense>
  );
}

export function Notifications() {
  const { rows, run, uid, client, mock, cal, day } = useFlow();
  const { reach, lost, load, here } = useReach();
  const [, tick] = useState(0);
  const now = Date.now();
  const { waiting, earlier } = reachFocus(reach?.items ?? [], now, cal, reach?.settings.eveningAt);
  const ends = waiting?.kind === "start" ? (waiting as ClockItem).endsAtMs : undefined;
  useEffect(() => {
    // Evening eligibility can change even when an inbox refresh fails.
    const minute = 60_000 - (now % 60_000);
    const wait = typeof ends === "number" ? Math.min(minute, ends - now) : minute;
    const timer = setTimeout(() => tick(n => n + 1), wait + 20);
    return () => clearTimeout(timer);
  }, [ends, now]);
  const when = (ms: number) => (cal.date(ms) === day ? "" : `${cal.date(ms)} `) + words(cal.timeZone).time(ms);
  return (
    <>
      <QuietTimes />
      {ScheduledReminders && reach && <Suspense fallback={<output>Loading reminders…</output>}>
        <ScheduledReminders key={uid} settings={reach.settings} />
      </Suspense>}
      {Medicine && <MedicineSection />}
      <Newest reach={reach} load={load} now={now} />
      {mock && <p className="quiet">The coach does not write first in practice.</p>}
      {!mock && !lost && !reach && <output>Loading the coach’s messages…</output>}
      {lost && !reach && (
        <section>
          <p>The coach’s messages didn’t load.</p>
          <Button onClick={() => void load()}>Try again</Button>
        </section>
      )}
      {(!!earlier.length || (reach && !waiting && !rows.notifications.length)) && (
        <section>
          <h2>From the coach</h2>
          {!earlier.length && (
            <Empty>Nothing yet. The coach writes in the morning, when a block starts and in the evening.</Empty>
          )}
          {!!earlier.length && (
            <ul className="reach-list">
              {earlier.map((item) => (
                <li key={item.id}>
                  <small>
                    {about(item).from} · {when(item.sentAt)} · {states[item.state]}
                    {item.state === "snoozed" && ` at ${when(item.dueAt)}`}
                  </small>
                  <CoachBody item={item} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {!!rows.notifications.length && (
        <Button
          disabled={!rows.notifications.some((n) => !n.readAt)}
          onClick={() => run(() => client.markAllNotificationsRead(uid))}
        >
          Mark all as read
        </Button>
      )}
      {rows.notifications.map((n) => (
        <section key={n._id}>
          <h3 dir="auto">{n.title}</h3>
          <p dir="auto">{n.body}</p>
          {n.readAt ? (
            <small>Read</small>
          ) : (
            <Button onClick={() => run(() => client.markNotificationRead(uid, n._id))}>
              Unread · Mark read
            </Button>
          )}
        </section>
      ))}
      {reach && <CoachSettings settings={reach.settings} load={load} />}
      {reach && <BrowserMessages settings={reach.settings} here={here} load={load} />}
    </>
  );
}
