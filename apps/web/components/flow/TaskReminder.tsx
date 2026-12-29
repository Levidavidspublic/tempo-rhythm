import { useEffect, useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { shift } from "@/lib/insforge/flow/dates";
import { callFlow } from "@/lib/insforge/flow/operations";
import { currentPush } from "@/lib/reach/browser";
import type { ReachSettings } from "@/lib/reach/types";
import { Button, Field, useFlow } from "./ui";

type Status = { settings: ReachSettings; here?: boolean; timer?: boolean; missed?: string };

export function TaskReminder({ taskId }: { taskId?: string }) {
  const { cal, run, go } = useFlow();
  const [time, set] = useState("08:30");
  const [saved, show] = useState<number>();
  const [status, report] = useState<Status>();
  const [endpoint, remember] = useState<string>();
  const [preview, allow] = useState(false);
  const gate = useHelpGate();
  const warning = gate.read(time);
  useEffect(() => {
    let live = true;
    async function check() {
      const push = await currentPush();
      const state = await callFlow<Status>("reach", "settings", push ? { endpoint: push.endpoint } : {});
      if (!live) return;
      report(state);
      remember(state.here && state.settings.browserOn && state.settings.pushKey &&
        typeof Notification !== "undefined" && Notification.permission === "granted" ? push?.endpoint : undefined);
    }
    const load = () => void check().catch(() => { if (live) report(undefined); });
    load();
    window.addEventListener("focus", load);
    return () => { live = false; window.removeEventListener("focus", load); };
  }, []);
  if (!taskId) return status?.missed ? <output>Missed or unopened reminder · <bdi>{status.missed}</bdi></output> : null;
  return <details className="text-lg">
    <summary>Remind me</summary>
    <div className="stack">
      <Field type="time" label="Reminder time" value={time} onChange={event => {
        set(event.target.value);
        show(undefined);
      }} />
      <p>Next occurrence in {cal.timeZone}. Uses the saved description.</p>
      {!status?.timer && <p>No recent timer check. Delivery is unconfirmed.</p>}
      {!endpoint ? <Button className="link" onClick={() => go("notifications")}>Notifications off or unverified here. Check settings</Button> :
        <label><input type="checkbox" checked={preview} onChange={e => allow(e.target.checked)} /> Show notes on this lock screen</label>}
      <p>Quiet hours, pauses and daily limits can delay reminders.</p>
      {warning ? <Help hint={warning.hint} close={() => gate.close(warning)} /> :
        <Button disabled={!time || !!saved} onClick={() => run(async () => {
          const today = cal.date();
          const at = cal.at(today, time);
          const dueAt = at > Date.now() ? at : cal.at(shift(today, 1), time);
          await callFlow("reach", "remind", { taskId, dueAt, previewEndpoint: preview ? endpoint : undefined });
          show(dueAt);
        })}>Save reminder</Button>}
      {saved && <output>Saved for {cal.date(saved)} at {cal.time(saved)}.</output>}
    </div>
  </details>;
}
