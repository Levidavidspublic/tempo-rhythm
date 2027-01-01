"use client";
import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Field, Select } from "../../flow/ui";
import { Drafts, openDrafts } from "../../flow/Pages";
import { HelpForm } from "../../flow/HelpForm";
import { words } from "../../../lib/time/words";
import type { Clock, Item } from "../../../lib/calendar/schedule";
import {
  agenda,
  colours,
  type CalendarPort,
  type Change,
  type View,
} from "../../../lib/parts/calendars/model";
import "./style.css";

const conflict = "This calendar changed elsewhere. Load the changes, then try again.";
const endpoint = "/api/parts/calendars";
function remote(owner: string): CalendarPort {
  return async (change, revision, zone) => {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({ owner, revision, zone, change }),
    });
    if (!response.ok) throw Error(String(response.status));
    return response.json();
  };
}
type Props = { uid: string; cal: Clock; day: string; items?: Item[]; port?: CalendarPort; /** Opened by a button outside, so the list shows at once. */ opened?: boolean };
type Saved = View & { undo?: boolean; token?: string };
const names = Object.fromEntries(colours.map((c) => [c, c]));
const timeFields = { type: "number", min: 0, max: 240, required: true };
export default function Calendars({ uid, cal, day, items, port, opened }: Props) {
  const [saved, set] = useState<Saved>();
  const [panel, show] = useState(opened ? "list" : "");
  const [pending, wait] = useState(false);
  const [message, tell] = useState("");
  const [error, fail] = useState("");
  const [url, link] = useState("");
  // Use the workspace's account-scoped tab drafts for words only. A private
  // subscription URL is a credential and must never enter draft storage.
  const workspace = useContext(Drafts);
  const drafts = useRef(workspace);
  const draftKey = "form:other-calendars:" + panel;
  const address = useRef("");
  const active = useRef(false);
  const zone = cal.timeZone;
  const toggle = useRef<HTMLButtonElement>(null);
  const restore = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (pending || !restore.current) return;
    if (document.activeElement === document.body) restore.current.focus();
    restore.current = null;
  }, [pending]);
  const body = useRef<HTMLDivElement>(null);
  function open(next: string) {
    show(next);
    fail("");
    tell("");
    requestAnimationFrame(() =>
      next ? body.current?.querySelector<HTMLElement>("h3")?.focus() : toggle.current?.focus()
    );
  }
  async function send(change: Change, auto = false) {
    if (active.current) return;
    active.current = true;
    wait(true);
    fail("");
    tell("");
    try {
      const next = await (port ?? remote(uid))(change, saved?.revision ?? 0, zone);
      drafts.current ??= openDrafts(uid);
      if (change.op === "add" || change.op === "rest" || change.op === "rename") {
        if (drafts.current.pages.delete(draftKey)) drafts.current.flush();
        if (change.op === "add") address.current = "";
      }
      set(next);
      if (!next.sharing || change.op === "read") link("");
      if (next.token) link(location.origin + endpoint + "?key=" + next.token);
      if (!auto) {
        if (change.op !== "refresh" && change.op !== "read") open("list");
        tell(
          change.op === "refresh"
            ? next.feeds.some((f) => f.broken)
              ? "Some calendars could not refresh."
              : "Calendars refreshed."
            : change.op === "stop"
              ? "The address has stopped."
              : change.op === "undo"
                ? "Change undone."
                : change.op === "read"
                  ? "Up to date."
                  : "Saved."
        );
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "403") {
        address.current = "";
        set(undefined);
        link("");
        fail("You need access to this calendar. Sign in again.");
      } else if (code === "409")
        fail(conflict);
      else
        fail(
          change.op === "add"
            ? "Could not read this calendar. Try again later."
            : "Could not reach your calendars. Try again."
        );
    } finally {
      active.current = false;
      wait(false);
    }
  }
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  });
  useEffect(() => {
    void latest.current({ op: "read" }, true);
  }, []);
  useEffect(() => {
    if (!saved?.feeds.length || (panel && panel !== "list")) return;
    function check() {
      if (
        !document.hidden &&
        saved?.feeds.some((f) => f.zone !== zone || Date.now() - f.refreshed >= 900000)
      )
        void latest.current({ op: "refresh" }, true);
    }
    const timer = setInterval(check, 900000);
    document.addEventListener("visibilitychange", check);
    if (
      saved.feeds.some((f) => !f.broken && (f.zone !== zone || Date.now() - f.refreshed >= 900000))
    )
      check();
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [saved, zone, panel]);
  const clock = words(zone);
  const feed = saved?.feeds.find((f) => f.id === panel);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    const data = new FormData(event.currentTarget);
    const get = (k: string) => String(data.get(k) ?? "");
    const label = { name: get("name"), colour: get("colour") };
    if (panel === "rest")
      return void send({
        op: "rest",
        period: {
          name: label.name,
          day: get("day"),
          start: get("start"),
          end: get("end"),
          weekly: data.has("weekly"),
        },
      });
    if (panel === "padding")
      return void send({
        op: "padding",
        travel: Number(get("travel")),
        pause: Number(get("pause")),
      });
    if (feed) return void send({ op: "rename", id: feed.id, label });
    if (panel === "add") void send({ op: "add", label, address: get("address").trim() });
  }
  function schedule() {
    if (!saved || !items) return;
    try {
      return agenda(saved, cal, day, {
        blocks: items.filter((i) => i.localDate),
        events: items.filter((i) => !i.localDate),
      });
    } catch {
      return;
    }
  }
  const view = schedule();
  const partial = saved?.feeds.some((f) => f.partial);
  const actions = (
    <div className="other-actions">
      <Button type="submit" className="primary">
        Save
      </Button>
      <Button onClick={() => open("list")}>Cancel</Button>
    </div>
  );
  return (
    <section className="other-cal" aria-label="My other calendars">
      {view?.warning && (
        <p aria-live="polite" dir="auto">
          {view.warning}
        </p>
      )}
      {!opened && <Button ref={toggle} aria-expanded={!!panel} onClick={() => open(panel ? "" : "list")}>
        My other calendars{saved?.feeds.length ? " · " + saved.feeds.length : ""}
      </Button>}
      {saved &&
        !panel &&
        view?.events.map((e, i) => (
          <p key={i} data-ink={e.colour}>
            {e.allDay ? "All day" : clock.range(e.startsAtMs!, e.endsAtMs!)} · <bdi>{e.title}</bdi>{" "}
            · <bdi>{e.source}</bdi>
          </p>
        ))}
      <output dir="auto">{pending ? "Checking calendars…" : message}</output>
      {partial && (
        <p aria-live="polite">Some events could not be read. Free time is uncertain.</p>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          {(error === conflict || !saved) && (
            <Button onClick={() => send({ op: "read" })}>
              {error === conflict ? "Load changes" : "Try again"}
            </Button>
          )}
        </p>
      )}
      {saved && panel && (
        <div ref={body}>
          <fieldset disabled={pending}>
            {panel === "list" ? (
              <>
                <h3 tabIndex={-1}>Time for {clock.day(day)}</h3>
                {!saved.feeds.length && (
                  <p>Add a private iCalendar address. Only you can see these events here.</p>
                )}
                {view?.events.map((e, i) => (
                  <p key={i} data-ink={e.colour}>
                    <strong>
                      <bdi>{e.title}</bdi>
                    </strong>{" "}
                    · {e.allDay ? "All day" : clock.range(e.startsAtMs!, e.endsAtMs!)} ·{" "}
                    <bdi>{e.source}</bdi>
                  </p>
                ))}
                {view?.kept.map((r) => (
                  <p key={r.id + r.startsAtMs!}>
                    Kept free · <bdi>{r.title}</bdi> · {clock.range(r.startsAtMs!, r.endsAtMs!)}
                  </p>
                ))}
                {!view || view.stale || error ? (
                  !partial && (
                    <p>Free time is uncertain. Check the date and refresh your calendars.</p>
                  )
                ) : (
                  <p>
                    Free time
                    {view.free.length ? view.free.map(g=><span className="other-gap" key={g.start}><bdi dir="ltr">{clock.time(g.start)} – {cal.date(g.end)===day?clock.time(g.end):"midnight"}</bdi></span>) : " · No gaps today."}
                  </p>
                )}
                <div className="other-actions">
                  {saved.feeds.length < 6 && (
                    <Button className="primary" onClick={() => open("add")}>
                      Add calendar
                    </Button>
                  )}
                  {saved.feeds.length > 0 && (
                    <Button onClick={(event) => {
                      restore.current = event.currentTarget;
                      void send({ op: "refresh" });
                    }}>Refresh now</Button>
                  )}
                  {saved.undo && (
                    <Button onClick={() => send({ op: "undo" })}>Undo last edit</Button>
                  )}
                </div>
                {saved.feeds.length === 6 && <p>Remove a calendar to add another.</p>}
                {saved.feeds.length > 0 && (
                  <p dir="auto">Read only. Checks every 15 minutes while this page is open.</p>
                )}
                {saved.feeds.map((f) => (
                  <div key={f.id} data-ink={f.colour}>
                    <strong>
                      <bdi>{f.name}</bdi>
                    </strong>{" "}
                    · Last refreshed {clock.when(f.refreshed)}
                    {f.broken && (
                      <p role="alert">Could not refresh. These are the last saved events.</p>
                    )}
                    <div className="other-actions">
                      <Button onClick={() => open(f.id)}>Name and colour</Button>
                      <Button
                        aria-label={"Remove " + f.name}
                        onClick={() => send({ op: "remove", id: f.id })}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
                <h3>Time to keep free</h3>
                {saved.rest.map((r) => (
                  <p key={r.id}>
                    <bdi>{r.name}</bdi> · <bdi dir="ltr">{r.day} · {r.start} – {r.end}</bdi>
                    {r.weekly ? " · Weekly" : ""}{" "}
                    <Button
                      aria-label={"Remove " + r.name}
                      onClick={() => send({ op: "remove", id: r.id })}
                    >
                      Remove
                    </Button>
                  </p>
                ))}
                <p>
                  Travel before events · {saved.travel} min
                  <br />
                  Pause after events · {saved.pause} min
                </p>
                <div className="other-actions">
                  {saved.rest.length < 100 ? (
                    <Button onClick={() => open("rest")}>Keep time free</Button>
                  ) : (
                    <p>Remove a saved time to add another.</p>
                  )}
                  <Button onClick={() => open("padding")}>Travel and pause</Button>
                </div>
                <h3>Tempo calendar</h3>
                <p>
                  Anyone with this address can read your Tempo event names and times. Other
                  calendars stay private.
                </p>
                {url && (
                  <Field
                    label="Private address · copy it now"
                    dir="ltr"
                    readOnly
                    value={url}
                    onFocus={(e) => e.target.select()}
                  />
                )}
                {saved.sharing ? (
                  <>
                    <p>Sharing is on. Stopping the address cannot erase copies already made.</p>
                    <Button onClick={() => send({ op: "stop" })}>Stop sharing</Button>
                  </>
                ) : (
                  <Button onClick={() => send({ op: "share" })}>Create private address</Button>
                )}
              </>
            ) : (
              <HelpForm goal="name">
                <form key={panel} noValidate onSubmit={submit} autoComplete="off">
                  <h3 tabIndex={-1}>
                    {panel === "add"
                      ? "Add calendar"
                      : panel === "padding"
                        ? "Travel and pause"
                        : panel === "rest"
                          ? "Keep time free"
                          : "Name and colour"}
                  </h3>
                  {panel === "padding" ? (
                    <>
                      <Field
                        label="Travel before, in minutes"
                        name="travel"
                        defaultValue={saved.travel}
                        {...timeFields}
                      />
                      <Field
                        label="Pause after, in minutes"
                        name="pause"
                        defaultValue={saved.pause}
                        {...timeFields}
                      />
                    </>
                  ) : (
                    <>
                      <Field
                        label={panel === "rest" ? "Your words" : "Calendar name"}
                        name="name"
                        dir="auto"
                        required
                        maxLength={100}
                        defaultValue={drafts.current?.pages.get(draftKey)?.title ?? feed?.name}
                        onChange={({ currentTarget: { value: title } }) => {
                          const store = drafts.current;
                          if (!store) return;
                          if (title === (feed?.name ?? "")) store.pages.delete(draftKey);
                          else store.pages.set(draftKey, {
                            title, body: "", inline: "", base: { title: feed?.name ?? "", body: "" },
                          });
                          store.flush();
                        }}
                      />
                      {panel === "rest" ? (
                        <>
                          <Field
                            label="First day"
                            type="date"
                            name="day"
                            defaultValue={day}
                            required
                          />
                          <Field label="From" type="time" name="start" required />
                          <Field label="Until" type="time" name="end" required />
                          <p>An earlier or equal end time means the next day.</p>
                          <label>
                            <input type="checkbox" name="weekly" /> Every week
                          </label>
                        </>
                      ) : (
                        <>
                          {panel === "add" && (
                            <Field
                              label="Private iCalendar address"
                              type="password"
                              dir="ltr"
                              name="address"
                              defaultValue={address.current}
                              onChange={(e) => { address.current = e.currentTarget.value; }}
                              autoComplete="off"
                              required
                              maxLength={2048}
                              placeholder="https://…"
                            />
                          )}
                          <Select
                            label="Colour"
                            name="colour"
                            items={names}
                            defaultValue={feed?.colour ?? colours[saved.feeds.length % 4]}
                          />
                        </>
                      )}
                    </>
                  )}
                  {actions}
                </form>
              </HelpForm>
            )}
          </fieldset>
        </div>
      )}
    </section>
  );
}
