"use client";

import { WritingArea } from "@/components/coach-crisis/WritingField";
import { useCallback, useEffect, useRef, useState } from "react";
import { Help } from "../../coach-crisis/Help";
import { usePlannerText } from "../../flow/Pages";
import { HelpFirst } from "../../flow/JobTeam";
import { Button, Field } from "../../flow/ui";
import { leaveMedicine } from "../../../lib/ai/dose";
import type { ReachSettings } from "../../../lib/reach/types";
import styles from "./reminders.module.css";

type Item = { id: string; step: string; due: number | null; state: "sent" | "expired" | "waiting"; channel: string };
type Entry = { id: string; body: string; sent: number; phone: string | null; mail: string | null };
type Inbox = { items: Item[]; history: Entry[] };
const status: Record<string, string> = {
  accepted: "Accepted by service. Arrival unknown.",
  failed: "Couldn’t send.",
  preview: "Preview only. No email sent.",
  unavailable: "Unavailable. No email sent.",
  unknown: "Arrival unknown.",
};
const channels: Record<string, string> = { app: "In Tempo", push: "Tempo and phone", mail: "Tempo and email preview" };

export default function Reminders({ settings }: { settings: ReachSettings }) {
  const draft = usePlannerText("part-reminders", "", "", { when: "", channel: "app", follow: "stop" });
  const [data, setData] = useState<Inbox>();
  const feedback = useRef<HTMLOutputElement>(null);
  const [saveMessage, reportSave] = useState("");
  const [message, say] = useState("");
  const [help, showHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undo, remember] = useState<string>();
  const [later, choose] = useState<string>();
  const turn = useRef(0);
  const request = useCallback(async (op: string, input: Record<string, unknown> = {}) => {
    const n = ++turn.current;
    try {
      const response = await fetch("/api/flow/reminders", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ op, ...input }),
      });
      if (!response.ok) throw Error();
      const result: Inbox & { help?: boolean; medicine?: boolean } = await response.json();
      if (turn.current !== n) return false;
      if (result.help) showHelp(true);
      else if (result.medicine) reportSave(leaveMedicine(String(input.step)));
      else {
        setData(result);
        return true;
      }
    } catch {
      if (turn.current === n) (op === "add" ? reportSave : say)("I couldn’t check your reminders. Please try again.");
    }
    return false;
  }, []);
  useEffect(() => {
    if (busy) return;
    void request("list");
    const timer = setInterval(() => void request("list"), 30000);
    return () => clearInterval(timer);
  }, [busy, request]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => remember(undefined), 60000);
    return () => clearTimeout(timer);
  }, [undo]);

  async function change(op: string, id: string, delay?: string) {
    setBusy(true);
    if (await request(op, { id, delay })) {
      remember(op === "undo" ? undefined : id);
      say(op === "undo" ? "Restored." : op === "done" ? "Done." : "Time changed.");
      choose(undefined);
    }
    setBusy(false);
  }
  const time = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className={styles.sheet}>
      <h2>My reminders</h2>
      <p>Quiet from {settings.quietFrom} to {settings.quietTo}. Up to {settings.maxPerDay} messages a day, including the coach.</p>
      {(settings.pausedUntil ?? 0) > Date.now() && <p>Paused for today.</p>}
      <output>{message}</output>
      {undo && <Button disabled={busy} onClick={() => change("undo", undo)}>Undo</Button>}
      {data?.items.map(item => (
        <article key={item.id}>
          <strong dir="auto">{item.step}</strong>
          <p>{item.state === "expired" ? "Time passed. No message sent." : item.state === "sent" ? "Ready now" : item.due && time(item.due)} · {channels[item.channel]}</p>
          <div className={styles.actions}>
            <Button disabled={busy} onClick={() => change("done", item.id)}>{item.state === "waiting" ? "Cancel reminder" : "Done"}</Button>
            <Button aria-expanded={later === item.id} onClick={() => choose(later === item.id ? undefined : item.id)}>Not now</Button>
          </div>
          {later === item.id && <div className={styles.actions}>
            {Object.entries({ ten: "10 minutes", hour: "1 hour", tomorrow: "Tomorrow morning" }).map(([delay, label]) =>
              <Button key={delay} disabled={busy} onClick={() => change("later", item.id, delay)}>{label}</Button>)}
          </div>}
        </article>
      ))}
      <HelpFirst goal="step">
        {help && <Help close={() => showHelp(false)} />}
        <form noValidate onInput={() => { showHelp(false); reportSave(""); }} onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          const due = new Date(String(fields.get("when"))).getTime();
          if (!String(fields.get("step")).trim()) return reportSave("Write the first small step.");
          if (draft.description.value.length > 240) return reportSave("Use 240 characters or fewer.");
          if (!(due > Date.now())) return reportSave("Choose a time in the future.");
          if (draft.fields.channel === "push" && !settings.browserOn)
            return reportSave("Phone messages are off. Choose another option or turn on browser messages below.");
          setBusy(true);
          if (await request("add", { step: fields.get("step"), due, channel: fields.get("channel"), follow: fields.get("follow"), dismissed: true })) {
            reportSave("Reminder saved.");
            feedback.current?.focus();
            draft.clear();
            remember(undefined);
          }
          setBusy(false);
        }}>
          <fieldset disabled={busy}>
            <label>First small step (up to 240 characters)<WritingArea {...draft.description} name="step" rows={2} dir="auto" placeholder="Open the notebook" required /></label>
            <Field {...draft.field("when")} label="When" name="when" type="datetime-local" required />
            <label>How to remind me
              <select {...draft.field("channel")} name="channel">
                <option value="app">Quiet · in Tempo</option>
                <option value="push" disabled={!settings.browserOn}>Also on my phone</option>
                <option value="mail">Also by email · preview only</option>
              </select>
            </label>
            {!settings.browserOn && <p>To use your phone, turn on browser messages below.</p>}
            <label>If I don’t answer
              <select {...draft.field("follow")} name="follow">
                <option value="stop">Let it go</option>
                <option value="once">Once more in 10 minutes</option>
                <option value="small">Try one minute of it in 10 minutes</option>
                <option value="tonight">Tell me tonight at {settings.eveningAt}</option>
              </select>
            </label>
            <Button type="submit" className="primary">Save reminder</Button>
          </fieldset>
          <output ref={feedback} tabIndex={-1}>{saveMessage}</output>
        </form>
      </HelpFirst>
      <details>
        <summary>Delivery history</summary>
        {data && !data.history.length && <p>No messages yet.</p>}
        {data?.history.map(entry => <article key={entry.id}>
          <p dir="auto">{entry.body}</p>
          <p>In Tempo · {time(entry.sent)}</p>
          {entry.phone && <p>Phone · {status[entry.phone]}</p>}
          {entry.mail && <p>Email · {status[entry.mail]}</p>}
        </article>)}
      </details>
    </div>
  );
}
