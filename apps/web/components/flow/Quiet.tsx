import "./areas/quiet.css";
import { FieldLabel } from "@/components/ui/field";
import { useEffect, useState } from "react";
import { Moon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  bands,
  channels,
  validSettings,
  workDay,
  type Rule,
  type Settings,
} from "@/lib/quiet";
import { callFlow } from "@/lib/insforge/flow/operations";
import { useQuiet } from "@/lib/quiet-store";
import { calendar, shift, validDay } from "@/lib/insforge/flow/dates";
import { Button, Field, Sheet, useFlow } from "./ui";
import { usePlannerText } from "./Pages";

const places = [
  ["Amman", 31.95, 35.93, "Asia/Amman"],
  ["Berlin", 52.52, 13.405, "Europe/Berlin"],
  ["Cairo", 30.04, 31.24, "Africa/Cairo"],
  ["Dubai", 25.2, 55.27, "Asia/Dubai"],
  ["Istanbul", 41.01, 28.98, "Europe/Istanbul"],
  ["Jakarta", -6.21, 106.85, "Asia/Jakarta"],
  ["Jerusalem", 31.78, 35.22, "Asia/Jerusalem"],
  ["London", 51.51, -0.13, "Europe/London"],
  ["Los Angeles", 34.05, -118.24, "America/Los_Angeles"],
  ["Mecca", 21.42, 39.83, "Asia/Riyadh"],
  ["New York", 40.71, -74.01, "America/New_York"],
  ["Paris", 48.86, 2.35, "Europe/Paris"],
  ["Sydney", -33.87, 151.21, "Australia/Sydney"],
  ["Toronto", 43.65, -79.38, "America/Toronto"],
] as const;
async function hours([, lat, lon, zone]: (typeof places)[number], day: string) {
  const { PrayerTimes, Coordinates, CalculationMethod } =
    await import("@/lib/adhan");
  const p = new PrayerTimes(
    new Coordinates(lat, lon),
    new Date(day + "T12:00"),
    CalculationMethod.MuslimWorldLeague(),
  );
  const cal = calendar(zone);
  return Object.fromEntries(
    Object.entries({
      Dawn: p.fajr,
      Noon: p.dhuhr,
      Afternoon: p.asr,
      Sunset: p.sunset,
      Night: p.isha,
    }).map(([key, date]) => [key, cal.time(date.getTime())]),
  );
}
type Draft = ReturnType<typeof usePlannerText>;
function Helpers({ draft, adding }: { draft: Draft; adding: boolean }) {
  const { fields: f, field, change } = draft;
  const [result, set] = useState<{
    zone: string;
    day: string;
    times: Record<string, string>;
  }>();
  const [problem, warn] = useState("");
  async function compute() {
    const place = places.find(
      ([name]) => name.toLowerCase() === f.place.trim().toLowerCase(),
    );
    if (!place || !validDay(f.start))
      return warn("Choose a listed place and a start day.");
    const zone = place[3];
    try {
      const times = await hours(place, f.start);
      set({ times, zone, day: f.start });
      warn("");
    } catch {
      warn("Times are unavailable here. Set the hours by hand.");
    }
  }
  return (
    <details>
      <summary className="cursor-pointer">Sunset and prayer times</summary>
      <p>
        Calculated on this device with Adhan (MIT), Muslim World League method.
        Check with your own community.
      </p>
      <Field
        label="Place"
        list="quiet-places"
        {...field("place")}
        onChange={(e) => change({ place: e.target.value, solar: "" })}
      />
      <datalist id="quiet-places">
        {places.map(([name]) => (
          <option key={name}>{name}</option>
        ))}
      </datalist>
      <Button onClick={() => void compute()}>Show hours</Button>
      {problem && <p role="alert">{problem}</p>}
      {result &&
        result.day === f.start &&
        places.find(
          ([name]) => name.toLowerCase() === f.place.trim().toLowerCase(),
        )?.[3] === result.zone && (
          <>
            <p>
              {result.day} · {result.zone}. You can change either hour.
            </p>
            {adding && (
              <Button
                onClick={() =>
                  change({
                    solar: f.place,
                    start: result.day,
                    end: result.day,
                    zone: result.zone,
                    from: result.times.Dawn,
                    to: result.times.Sunset,
                    days: "30",
                    weekly: "false",
                  })
                }
              >
                30 days from dawn to sunset
              </Button>
            )}
            {Object.entries(result.times).map(([name, time]) => (
              <div className="line" key={name}>
                <span className="grow">
                  {name} {time}
                </span>
                <Button
                  aria-label={"Start at " + name}
                  onClick={() =>
                    change({ from: time, zone: result.zone, solar: "" })
                  }
                >
                  Start
                </Button>
                <Button
                  aria-label={"End at " + name}
                  onClick={() =>
                    change({ to: time, zone: result.zone, solar: "" })
                  }
                >
                  End
                </Button>
              </div>
            ))}
          </>
        )}
    </details>
  );
}
const size = "quiet-times";
function Editor({
  base,
  index,
  close,
}: {
  base: Settings;
  index: number;
  close: () => void;
}) {
  const flow = useFlow();
  const { save } = useQuiet(flow);
  const rule = base.rules[index];
  const draft = usePlannerText("quiet:" + index, rule?.name ?? "", "", {
    start: rule?.start.slice(0, 10) ?? flow.day,
    end: rule?.end.slice(0, 10) ?? flow.day,
    from: rule?.start.slice(11) ?? "16:00",
    to: rule?.end.slice(11) ?? "17:30",
    stop: rule?.stop ?? "",
    zone: rule?.zone ?? flow.cal.timeZone,
    weekly: String(rule?.weekly ?? false),
    quiet: (rule?.quiet ?? channels).join(","),
    place: "",
    solar: "",
    days: "1",
  });
  const { fields: f, field, change } = draft;
  const [error, warn] = useState("");
  const [busy, lock] = useState(false);
  const chosen = channels.filter((c) => f.quiet.split(",").includes(c));
  async function submit() {
    const next = { ...base, rules: [...base.rules] };
    const place = places.find(
      ([name]) => name.toLowerCase() === f.solar.trim().toLowerCase(),
    );
    lock(true);
    try {
      for (let i = 0; i < Number(f.days); i++) {
        const sun = place ? await hours(place, shift(f.start, i)) : null;
        const item: Rule = {
          name: draft.title.value,
          zone: f.zone,
          start: shift(f.start, i) + "T" + (sun?.Dawn ?? f.from),
          end: shift(f.end, i) + "T" + (sun?.Sunset ?? f.to),
          stop: f.stop,
          weekly: f.weekly === "true",
          quiet: chosen,
        };
        if (index < 0) next.rules.push(item);
        else next.rules[index] = item;
      }
      if (!validSettings(next))
        return warn(
          "Check the name, time zone and hours. End after the start. Stop work earlier. Pick at least one thing to quiet.",
        );
      await save(next);
      draft.clear();
      close();
    } catch {
      warn(
        "Couldn’t save. Your draft is here. Check your connection or reopen to see changes.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <Sheet
      label={rule ? "Edit quiet time" : "New quiet time"}
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        className={size}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy} className="grid gap-4 min-w-0">
          {draft.notice}
          {draft.review}
          <Field label="Name" required maxLength={120} {...draft.title} />
          <div className="grid grid-cols-2 gap-3">
            <Field
              type="date"
              label="Start day"
              required
              {...field("start")}
              onChange={(e) => change({ start: e.target.value, solar: "" })}
            />
            <Field
              type="time"
              required
              label="Start hour"
              {...field("from")}
              onChange={(e) => change({ from: e.target.value, solar: "" })}
            />
            <Field
              type="date"
              label="End day"
              required
              {...field("end")}
              onChange={(e) => change({ end: e.target.value, solar: "" })}
            />
            <Field
              type="time"
              required
              label="End hour"
              {...field("to")}
              onChange={(e) => change({ to: e.target.value, solar: "" })}
            />
          </div>
          <Helpers draft={draft} adding={!rule} />
          {f.solar && (
            <output>
              Hours follow dawn and sunset each day in {f.solar}. Changing an
              hour here sets it for all days. You can edit each day after
              saving.
            </output>
          )}
          <Field
            label="Time zone"
            required
            {...field("zone")}
            onChange={(e) => change({ zone: e.target.value, solar: "" })}
          />
          <FieldLabel className="line">
            <Checkbox
              checked={f.weekly === "true"}
              onCheckedChange={(v) =>
                change({ weekly: String(v), days: "1", solar: "" })
              }
            />
            Each week
          </FieldLabel>
          {!rule && f.weekly === "false" && (
            <Field
              type="number"
              label="Days to add, starting here"
              min={1}
              max={31}
              required
              {...field("days")}
            />
          )}
          <Field
            label="Stop work before it begins (optional)"
            type="time"
            {...field("stop")}
          />
          <fieldset className="grid gap-2">
            <legend>What stays quiet?</legend>
            <FieldLabel className="line">
              <Checkbox
                checked={chosen.length === channels.length}
                onCheckedChange={(v) =>
                  change({ quiet: v ? channels.join(",") : "" })
                }
              />
              All
            </FieldLabel>
            {channels.map((c) => (
              <FieldLabel key={c} className="line">
                <Checkbox
                  checked={chosen.includes(c)}
                  onCheckedChange={(v) =>
                    change({
                      quiet: (v
                        ? [...chosen, c]
                        : chosen.filter((x) => x !== c)
                      ).join(","),
                    })
                  }
                />
                {c}
              </FieldLabel>
            ))}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <Button type="submit" className="primary">
            Save quiet time
          </Button>
        </fieldset>
      </form>
    </Sheet>
  );
}

export function Manage({ close }: { close: () => void }) {
  const flow = useFlow();
  const { settings, ready, save, refresh } = useQuiet(flow);
  const [edit, set] = useState<{ index: number; base: Settings }>();
  const [error, warn] = useState("");
  const [notice, announce] = useState("");
  const edge = usePlannerText("quiet-edge", "", "", { edge: settings.edge });
  async function write(next: Settings) {
    try {
      await save(next);
      if (next.edge !== settings.edge) edge.clear();
      announce("Saved");
      warn("");
    } catch {
      warn("Couldn’t save. Try again.");
    }
  }
  if (edit) return <Editor {...edit} close={() => set(undefined)} />;
  return (
    <Sheet label="Quiet times" close={close}>
      <div className={size + " grid gap-4"}>
        {!ready ? (
          <Button onClick={() => void refresh()}>Load quiet times</Button>
        ) : (
          <>
            <Button
              className="primary"
              onClick={() => set({ index: -1, base: settings })}
            >
              Add quiet time
            </Button>
            {settings.rules.map((r, index) => (
              <section
                key={index}
                className="rounded-xl bg-muted p-3 break-words"
              >
                <strong dir="auto">{r.name}</strong>
                <p>
                  {r.start.replace("T", " ")} – {r.end.replace("T", " ")}
                </p>
                <p>
                  {r.zone} · {r.weekly ? "Each week" : "Once"}
                  {r.stop ? " · Stop work at " + r.stop : ""}
                </p>
                <p>{r.quiet.join(" · ")}</p>
                <div className="line">
                  <Button onClick={() => set({ index, base: settings })}>
                    Edit
                  </Button>
                  <Button
                    onClick={() => {
                      if (window.confirm("Remove this quiet time?"))
                        void write({
                          ...settings,
                          rules: settings.rules.filter((_, i) => i !== index),
                        });
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </section>
            ))}
            <Field label="My day ends at" type="time" {...edge.field("edge")} />
            <p>After midnight, the previous day stays open until this hour.</p>
            <Button
              onClick={() => {
                if (edge.fields.edge)
                  void write({ ...settings, edge: edge.fields.edge });
              }}
            >
              Save day end
            </Button>
            <output>{notice}</output>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}
type QuietSummary = { messages: number; morning: boolean; words: string[] | null };
function ReturnList({ start, end }: { start: number; end: number }) {
  const { uid, mock, rows } = useFlow();
  const [summary, set] = useState<QuietSummary>();
  useEffect(() => {
    if (mock) return;
    let active = true;
    const read = () => {
      void callFlow<QuietSummary>(
        "reach",
        "quiet_summary",
        { owner: uid, start, end },
      )
        .then((s) => {
          if (active) set(s);
        })
        .catch(() => {});
    };
    read();
    window.addEventListener("online", read);
    return () => {
      active = false;
      window.removeEventListener("online", read);
    };
  }, [start, end, uid, mock]);
  const events = [...rows.calendar_events, ...rows.time_blocks]
    .filter(
      (e) =>
        e.startsAtMs != null && e.startsAtMs >= start && e.startsAtMs < end,
    )
    .sort((a, b) => a.startsAtMs! - b.startsAtMs!);
  const messages = summary?.messages ?? 0;
  return (
    <details>
      <summary className="cursor-pointer">While it was quiet</summary>
      <ul>
        {events.slice(0, 3).map((e) => (
          <li key={e._id} dir="auto">
            {e.title}
          </li>
        ))}
        {summary?.words?.map((body, index) => (
          <li key={index} dir="auto">{body}</li>
        ))}
        {summary?.morning && <li>Your morning message rested.</li>}
        {messages > 0 && (
          <li>
            {messages} {messages === 1 ? "reminder" : "reminders"} stayed quiet.
          </li>
        )}
      </ul>
      {!events.length && !messages && !summary?.morning && (
        <p>No events to catch up on.</p>
      )}
    </details>
  );
}
export function QuietTimes({ dates }: { dates?: string[] }) {
  const flow = useFlow(),
    { cal } = flow;
  const { settings, error, refresh } = useQuiet(flow);
  const [open, set] = useState(false);
  const now = Date.now();
  const day = workDay(cal, now, settings.edge);
  const from = cal.startOfDay(dates?.[0] ?? day),
    to = cal.startOfDay(shift(dates?.at(-1) ?? cal.date(now), 1));
  const all = bands(settings.rules, from - 86400000, to + 8 * 86400000);
  const show = all.filter((s) => s.end > from && s.start < to);
  const display = show.filter((s) => dates || s.end > now);
  const primary = display.find((s) => s.end > now) ?? display[0];
  const recent = all
    .filter((s) => s.end <= now && now - s.end < 86400000)
    .at(-1);
  const weekday = new Intl.DateTimeFormat("en", {
    weekday: "long",
    timeZone: cal.timeZone,
  });
  return (
    <div className={size + " grid gap-2 min-w-0"}>
      {display
        .filter((s) => s === primary)
        .map((s) => (
          <div key={s.start} className="rounded-xl bg-muted p-3 break-words">
            <div className="line">
              <Moon aria-hidden size={19} />
              <strong>
                {s.start <= now && now < s.end
                  ? "Quiet until " +
                    weekday.format(s.end) +
                    " " +
                    cal.time(s.end)
                  : "Quiet · " +
                    cal.date(s.start) +
                    " " +
                    cal.time(s.start) +
                    " – " +
                    (cal.date(s.end) !== cal.date(s.start)
                      ? cal.date(s.end) + " "
                      : "") +
                    cal.time(s.end)}
              </strong>
            </div>
            <span dir="auto">{s.names.join(" · ")}</span>
          </div>
        ))}
      {display.length > 1 && (
        <details>
          <summary className="cursor-pointer">
            {display.length - 1} more quiet{" "}
            {display.length === 2 ? "time" : "times"}
          </summary>
          <ul>
            {display
              .filter((s) => s !== primary)
              .map((s) => (
                <li key={s.start}>
                  <bdi>{s.names.join(" · ")}</bdi> · {cal.date(s.start)}{" "}
                  {cal.time(s.start)} – {cal.date(s.end)} {cal.time(s.end)}
                </li>
              ))}
          </ul>
        </details>
      )}
      {!dates && day !== cal.date(now) && (
        <Button className="link" onClick={() => flow.go("plan", day)}>
          Open {day} · Your day ends at {settings.edge}
        </Button>
      )}
      {flow.screen === "today" &&
        recent &&
        !show.some((s) => s.start <= now && s.end > now) && (
          <ReturnList key={recent.end} start={recent.start} end={recent.end} />
        )}
      {error && (
        <Button onClick={() => void refresh()}>
          Try loading quiet times again
        </Button>
      )}
      <Button className="link justify-self-start" onClick={() => set(true)}>
        Quiet times
      </Button>
      {open && <Manage close={() => set(false)} />}
    </div>
  );
}
