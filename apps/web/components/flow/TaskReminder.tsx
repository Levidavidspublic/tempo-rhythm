import { useEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import type { Backend } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { callFlow, openPerson } from "@/lib/insforge/flow/operations";
import { findPush } from "@/lib/reach/browser";
import type { ReachSettings } from "@/lib/reach/types";
import { Button, Field, useFlow } from "./ui";

type Status = { reminderTimes?: number[]; reminderAt?: number | null; coachOff: boolean; settings: ReachSettings; here?: boolean; timer?: boolean; missed?: string };

/**
 * Nothing is sent to a person whose time zone is not known yet. The Inbox saves it too, but not everyone goes there first.
 * Another device may have saved one since this screen opened. So look again: the change is empty when there is one.
 */
export async function firstZone(client: Backend, uid: string, timeZone: string): Promise<Partial<ReachSettings>> {
  const [{ settings }, [chosen]] = await Promise.all([
    callFlow<Status>("reach", "settings"), client.list(uid, "user_preferences"),
  ]);
  return settings.timezone || chosen?.timeZone ? {} : { timezone: timeZone };
}

export function TaskReminder({ taskId, draftGate, showingHelp }: {
  taskId?: string; draftGate?: ReturnType<typeof useHelpGate>; showingHelp?: boolean;
}) {
  const { cal, prefs, client, uid, run, go, rows } = useFlow();
  const [draft, setDraft] = useState<string>();
  const [saved, show] = useState<number>();
  const [status, report] = useState<Status | null>();
  const [attempt, retry] = useState(0);
  const [endpoint, remember] = useState<string>();
  const [preview, allow] = useState(false);
  /** Counts the changes in this form. A change made while a save runs is newer than that save. */
  const edits = useRef(0);
  const edited = () => {
    edits.current++;
    show(undefined);
  };
  const ownGate = useHelpGate();
  // Saving still checks the saved task. A matching draft shares its dismissal.
  const gate = draftGate ?? ownGate;
  const task = taskId ? rows.tasks.find(row => row._id === taskId) : undefined;
  const warning = gate.read(task?.description ?? "", [], task?.title);
  useEffect(() => {
    let live = true;
    report(undefined);
    remember(undefined);
    async function check() {
      const push = taskId ? await findPush() : null;
      const state = await callFlow<Status>("reach", "settings", { taskId, endpoint: push?.endpoint });
      if (!live) return;
      report(state);
      show(undefined);
      remember(state.here && state.settings.browserOn && state.settings.pushKey &&
        typeof Notification !== "undefined" && Notification.permission === "granted" ? push?.endpoint : undefined);
    }
    void check().catch(() => { if (live) report(null); });
    const refresh = () => retry(attempt + 1);
    window.addEventListener("focus", refresh);
    return () => { live = false; window.removeEventListener("focus", refresh); };
  }, [attempt, taskId]);
  const times = status?.reminderTimes ?? (status?.reminderAt ? [status.reminderAt] : []);
  const time = draft ?? (times.length ? cal.time(times[0]) : "08:30");
  const failure = status === null && <>
    <output>Couldn’t load reminder settings.</output>
    <Button onClick={() => retry(n => n + 1)}>Retry settings</Button>
  </>;
  if (!taskId && failure) return failure;
  if (!taskId) return status?.missed ? <output>Missed or unopened reminder · <bdi>{status.missed}</bdi></output> : null;
  return <details className="text-lg">
    <summary>Remind me</summary>
    <div className="stack">
      {!!times.length && !saved && <p>Set for {times.map((at, i) =>
        i && cal.date(times[i - 1]) === cal.date(at) ? cal.time(at) : cal.date(at) + " at " + cal.time(at)
      ).join(", ")}.</p>}
      <Field type="time" label="Reminder time" value={time} onChange={event => {
        setDraft(event.target.value);
        edited();
      }} />
      <p>Next occurrence in {cal.timeZone}. Uses the saved description.</p>
      {failure}
      {status === undefined && <output>Loading reminder settings…</output>}
      {status && !status.timer && <p>No recent timer check. Delivery is unconfirmed.</p>}
      {status?.coachOff && <p>Reminders are off. Turn on “Let the coach write first” in Inbox to receive them.</p>}
      {status?.settings.slowed && <p>After two skips, the coach slows down. A held reminder will be tried again.</p>}
      {status && (!endpoint ? <Button className="link" onClick={() => go("notifications")}>Notifications off or unverified here. Check settings</Button> :
        !warning && !status?.coachOff && <label><input type="checkbox" checked={preview} onChange={e => {
          allow(e.target.checked);
          edited();
        }} /> Show notes on this lock screen</label>)}
      <p>Quiet hours, pauses and daily limits can delay reminders.</p>
      {warning ? !showingHelp && <Help typing hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} /> :
        !status?.coachOff &&
        <Button disabled={!task || !status || !time || !!saved} onClick={() => run(async () => {
          const person = openPerson();
          const sent = edits.current;
          const today = cal.date();
          const at = cal.at(today, time);
          const dueAt = draft === undefined && times.length ? times[0] : at > Date.now() ? at : cal.at(shift(today, 1), time);
          if (!status?.settings.timezone && !prefs.timeZone) {
            const { settings } = await callFlow<Status>("reach", "settings", { change: await firstZone(client, uid, cal.timeZone) }, undefined, undefined, person);
            report(current => current && { ...current, settings });
          }
          const result = await callFlow<{ dueAt?: number; coachOff?: boolean }>("reach", "remind", { taskId, dueAt, previewEndpoint: preview ? endpoint : undefined }, undefined, undefined, person);
          if (result.coachOff) report(current => current && { ...current, coachOff: true });
          if (result.dueAt) {
            const reminderAt = result.dueAt;
            if (edits.current === sent) setDraft(undefined);
            report(current => current && { ...current, reminderAt, reminderTimes: [reminderAt] });
          }
          if (edits.current === sent) show(result.dueAt);
        })}>{status?.reminderAt ? "Change reminder" : "Save reminder"}</Button>}
      {saved && !status?.coachOff && <output>Saved for {cal.date(saved)} at {cal.time(saved)}.</output>}
    </div>
  </details>;
}
