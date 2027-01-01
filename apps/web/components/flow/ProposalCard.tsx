import { Quiet, Choice } from "../look";
import { useNewLook } from "../look/mark";
import { useEffect, useState } from "react";
import { AnswerText } from "@/components/coach-crisis/Help";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Item } from "@/components/ui/item";
import type { FlowArea, Proposal } from "@/lib/insforge/flow/contract";
import { clock, minutes, shift, validDay, type calendar } from "@/lib/insforge/flow/dates";
import { callFlow } from "@/lib/insforge/flow/operations";
import { words } from "@/lib/time/words";
import { HelpFirst } from "./HelpFirst";
import { Area, Button, Field, Form, useFlow } from "./ui";

type Cal = ReturnType<typeof calendar>;
type EditField = {
  name: string;
  label: string;
  value: string;
  type?: "text" | "date" | "time" | "number" | "area";
  required?: boolean;
};
const kinds = {
  task: "Task",
  event: "Event",
  block: "Time block",
  page: "Page",
  memory: "Memory",
} as const;
const states = {
  pending: "Not saved yet. It waits for your yes.",
  accepted: "Saved",
  rejected: "Not saved",
  undone: "Undone. It is not saved.",
} as const;
const text = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const REJECTED_ELSEWHERE = "This was rejected in another tab. Nothing was saved.";

/** What Edit offers for each kind. Everything else in the payload stays as it was. */
export function editFields({ kind, payload: p }: Proposal, cal: Cal): EditField[] {
  const title: EditField = { name: "title", label: "Title", value: text(p.title), required: true };
  if (kind === "memory")
    return [{ name: "content", label: "Memory", value: text(p.content), type: "area", required: true }];
  if (kind === "page")
    return p.noteId
      ? [{ name: "after", label: "New text", value: text(p.after), type: "area" }]
      : [title, { name: "body", label: "Text", value: text(p.body), type: "area" }];
  if (kind === "block")
    return [
      title,
      { name: "day", label: "Day", value: text(p.localDate), type: "date", required: true },
      { name: "time", label: "Start", value: clock(Number(p.startMinute)), type: "time", required: true },
      { name: "minutes", label: "Minutes", value: text(p.durationMinutes), type: "number", required: true },
    ];
  if (kind === "event") {
    if (typeof p.startsAtMs !== "number")
      return [
        title,
        { name: "startDate", label: "Starts", value: text(p.startDate), type: "date", required: true },
        { name: "endDate", label: "Ends before", value: text(p.endDate), type: "date", required: true },
      ];
    const ends = typeof p.endsAtMs === "number" ? p.endsAtMs : null;
    return [
      title,
      { name: "day", label: "Day", value: cal.date(p.startsAtMs), type: "date", required: true },
      { name: "time", label: "Start", value: cal.time(p.startsAtMs), type: "time", required: true },
      { name: "endDay", label: "End day", value: ends === null ? "" : cal.date(ends), type: "date" },
      { name: "endTime", label: "End time (optional)", value: ends === null ? "" : cal.time(ends), type: "time" },
    ];
  }
  return [
    title,
    { name: "description", label: "Description", value: text(p.description), type: "area" },
    { name: "timeEstimate", label: "Minutes", value: text(p.timeEstimate), type: "number" },
  ];
}

/** What a form field makes of a text by itself: one kind of line end, and none in a one-line field. */
const inField = (v: string, type?: EditField["type"]) =>
  type === "area" ? v.replace(/\r\n?/g, "\n") : v.replace(/[\r\n]/g, "");

const withinMinute = (ms: number) => ((ms % 60000) + 60000) % 60000;

/** The payload with only the fields the person changed. The database checks it again. */
export function editedPayload(
  proposal: Proposal,
  values: Record<string, string>,
  cal: Cal
): Record<string, unknown> {
  const { kind, payload } = proposal;
  const next = { ...payload };
  const shown = new Map(
    editFields(proposal, cal).map((f) => [f.name, inField(f.value, f.type)] as const)
  );
  const changed = (...names: string[]) =>
    names.some((name) => values[name] !== undefined && values[name] !== shown.get(name));

  for (const key of ["title", "content", "body", "after", "startDate", "endDate"])
    if (shown.has(key) && changed(key)) next[key] = values[key];
  if (kind === "task") {
    if (changed("description")) next.description = values.description || null;
    if (changed("timeEstimate"))
      next.timeEstimate = values.timeEstimate ? Number(values.timeEstimate) : null;
  }
  if (kind === "block" && changed("day", "time", "minutes")) {
    const durationMinutes = Number(values.minutes);
    // The same clock time can happen twice in one night, so an unchanged start keeps its instant.
    const startsAtMs = changed("day", "time")
      ? cal.at(values.day, values.time)
      : Number(payload.startsAtMs);
    Object.assign(next, {
      localDate: values.day,
      startMinute: minutes(values.time),
      durationMinutes,
      startsAtMs,
      endsAtMs: startsAtMs + durationMinutes * 60000,
    });
  }
  if (kind === "event" && typeof payload.startsAtMs === "number") {
    // The form shows minutes. On another day, an unchanged clock time keeps its seconds too.
    const rest = (time: string, ms: unknown) =>
      typeof ms === "number" && !changed(time) ? withinMinute(ms) : 0;
    if (changed("day", "time"))
      next.startsAtMs = cal.at(values.day, values.time) + rest("time", payload.startsAtMs);
    if (changed("endDay", "endTime")) {
      if (values.endTime)
        next.endsAtMs =
          cal.at(values.endDay || values.day, values.endTime) + rest("endTime", payload.endsAtMs);
      else if ("endsAtMs" in payload) next.endsAtMs = null;
    }
  }
  return next;
}

/** The title that Accept saves. A changed page is only named, because its title does not change. */
function heading({ kind, title, payload: p }: Proposal) {
  return (kind === "memory" ? text(p.content).slice(0, 200) : text(p.title)).trim() || title;
}

function moment(ms: number, cal: Cal, offset = "") {
  const rest = withinMinute(ms);
  const seconds = rest ? `:${String(Math.floor(rest / 1000)).padStart(2, "0")}` : "";
  const fraction = rest % 1000 ? `.${String(rest % 1000).padStart(3, "0")}` : "";
  // "10:00 PM" has its seconds after the minutes, not after the letters.
  const time = words(cal.timeZone).time(ms).replace(/\p{Nd}+\P{Nd}\p{Nd}+/u, (at) => at + seconds + fraction);
  return `${cal.date(ms)} ${time}${offset}`;
}

function eventRange(start: number, end: number | null, cal: Cal) {
  const formatter = new Intl.DateTimeFormat("en", {
    timeZone: cal.timeZone,
    timeZoneName: "longOffset",
  });
  const offset = (ms: number) =>
    formatter.formatToParts(ms).find((part) => part.type === "timeZoneName")?.value
      .replace(/^GMT/, "").replace(/:00$/, "") || "+00";

  // Check both sides of each endpoint, even for an open-ended event or two
  // instants in the same occurrence of a repeated hour. Shifts can be less than an hour.
  const nearChange = (ms: number, at: string) =>
    offset(ms - 86400000) !== at || offset(ms + 86400000) !== at;
  const first = offset(start);
  const last = end === null ? first : offset(end);
  const show = first !== last || nearChange(start, first) || (end !== null && nearChange(end, last));
  const from = moment(start, cal, show ? ` ${first}` : "");
  if (end === null) return `${from}, no end time`;
  return `${from} – ${moment(end, cal, show ? ` ${last}` : "")}`;
}

const longDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const inWords = (date: string) => validDay(date) ? longDate.format(new Date(date)) : date;

/** One line with the rest of what Accept saves: when, how long, and the small fields. */
function details({ kind, payload: p }: Proposal, cal: Cal, day = (date: string) => date) {
  // Format only dates supplied by the calendar. A project name may itself contain a date.
  const dated = (range: string) => range.replace(/\b\d{4}-\d{2}-\d{2}\b/g, day);
  if (kind === "event") {
    if (typeof p.startsAtMs !== "number") {
      // The stored end day is the first day after the event.
      const first = text(p.startDate);
      const last = shift(text(p.endDate), -1);
      return `${first === last ? day(first) : `${day(first)} – ${day(last)}`}, all day`;
    }
    return dated(eventRange(p.startsAtMs, typeof p.endsAtMs === "number" ? p.endsAtMs : null, cal));
  }
  const facts =
    kind === "block"
      ? [
          `${day(text(p.localDate))} ${words(cal.timeZone).wall(clock(Number(p.startMinute)))}`,
          `${text(p.durationMinutes)} min`,
          text(p.kind),
          p.taskId && "linked to a task",
        ]
      : kind === "page"
        ? [text(p.pageType) && `${text(p.pageType)} page`, day(text(p.date))]
        : kind === "memory"
          ? [text(p.sector)]
          : [
              typeof p.dueAt === "number" && `due ${dated(text(p.dueOn) || moment(p.dueAt, cal))}`,
              typeof p.timeEstimate === "number" && `${p.timeEstimate} min`,
              p.priority && `${text(p.priority)} priority`,
              p.energy && `${text(p.energy)} energy`,
              text(p.flexibility),
              text(p.projectName) || (p.projectId && "in a project"),
              p.parentTaskId && "part of another task",
            ];
  return facts.filter(Boolean).join(", ");
}

function Words({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <h4>{label}</h4>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long text scrolls, so the keyboard must reach it */}
      <p className="proposal-text" dir="auto" tabIndex={0}>
        {children}
      </p>
    </div>
  );
}

/**
 * Something the AI wants to save, with Accept, Edit, Reject and Undo. `area` picks the address it
 * calls, POST /api/flow/<area>. `onChange` gets the new proposal, and the saved row's id after Accept.
 */
export function ProposalCard({
  proposal: given,
  before,
  area,
  onChange,
  onRefused,
}: {
  proposal: Proposal;
  before?: string;
  area: FlowArea;
  onRefused?: (proposal: Proposal) => void;
  onChange?: (proposal: Proposal, savedId?: string) => void;
}) {
  const { run, cal } = useFlow();
  const fresh = useNewLook() && area === "coach";
  const Accept = fresh ? Choice : Button;
  const Action = fresh ? Quiet : Button;
  const [proposal, setProposal] = useState(given);
  const [editing, edit] = useState(false);
  // The words of the open form, for help. The fields keep their own values.
  const [written, write] = useState("");
  const [confirmed, confirm] = useState("");
  const guard = before && confirmed !== before;
  const [now, setNow] = useState(Date.now);
  const [said, setSaid] = useState("");
  useEffect(() => setProposal(given), [given]);
  const { status, undoUntil, payload } = proposal;
  useEffect(() => {
    if (status !== "accepted" || !undoUntil) return;
    setNow(Date.now());
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, undoUntil - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [status, undoUntil]);

  async function decide(op: "accept" | "reject" | "undo", input: Record<string, unknown> = {}) {
    try {
      const out = await callFlow<{ proposal: Proposal; savedId?: string }>(area, `proposals.${op}`, {
        ...input,
        id: proposal.id,
      });
      setProposal(out.proposal);
      edit(false);
      write("");
      if (op === "accept" && out.proposal.status === "rejected") onRefused?.(out.proposal);
      else onChange?.(out.proposal, out.savedId);
      return out;
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : "";
      if (op !== "accept" || code !== "rejected") throw error;
      // The other tab has decided. The card says so and offers no buttons, and edited words stay readable on it.
      const refused = { ...proposal, ...input, status: "rejected" } as Proposal;
      setProposal(refused);
      edit(false);
      write("");
      setSaid(REJECTED_ELSEWHERE);
      onRefused?.(refused);
      return { proposal: refused };
    }
  }
  const line = details(proposal, cal);
  const display = details(proposal, cal, inWords);
  const Surface = editing && status === "pending" ? Card : Item;
  const title = heading(proposal);
  const steps = Array.isArray(payload.checklist) ? payload.checklist : [];
  const changed = proposal.kind === "page" && !!payload.noteId;
  return (
    <Surface
      asChild
      className={Surface === Card ? "proposal-card gap-3 px-5" : "proposal-card gap-3 px-0 text-base"}
      aria-label={title}
      data-component="ProposalCard"
      data-kind={proposal.kind}
      data-status={status}
    >
      <section aria-live="off" onSubmitCapture={event => {
        // Keep the edit form mounted. The first tap must not run a save or
        // produce a saved receipt, even if the message arrived during editing.
        if (editing && guard && before) {
          event.preventDefault();
          event.stopPropagation();
          confirm(before);
        }
      }}>
      <div className="grid justify-items-start gap-1">
        <Badge variant="secondary">{changed ? "Change to a page" : kinds[proposal.kind]}</Badge>
        <h3 dir="auto">{title}</h3>
        {line && (
          <p>
            {display === line ? line : (
              <>
                <span aria-hidden="true">{display}</span>
                <span className="sr-only">{line}</span>
              </>
            )}
          </p>
        )}
        {proposal.why && (
          <p className="quiet" dir="auto">
            <AnswerText text={proposal.why} />
          </p>
        )}
      </div>
      {before && status === "pending" && <small>From before your last message</small>}
      {editing && status === "pending" ? (
        <HelpFirst as="div" goal={written}>
        <div style={{ display: "contents" }} onInput={event => write(
          [...event.currentTarget.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"]')]
            .map(field => field.value).join("\n")
        )}>
        <Form
          label={before && !guard ? "Confirm and save" : "Save and accept"}
          submit={(data) =>
            decide("accept", {
              payload: editedPayload(
                proposal,
                // Page text keeps its spaces and line ends.
                Object.fromEntries([...data].map(([key, v]) => [key, String(v).replace(/\r\n/g, "\n")])),
                cal
              ),
            })
          }
        >
          {editFields(proposal, cal).map(({ type, value, ...field }) =>
            type === "area" ? (
              <Area key={field.name} {...field} defaultValue={value} />
            ) : (
              <Field key={field.name} {...field} type={type ?? "text"} defaultValue={value} />
            )
          )}
          <Button onClick={() => { edit(false); write(""); }}>Cancel</Button>
        </Form>
        </div>
        </HelpFirst>
      ) : (
        <>
          {changed && <Words label="Before">{text(payload.before)}</Words>}
          {changed && <Words label="After">{text(payload.after)}</Words>}
          {proposal.kind === "page" && !changed && <Words label="Text">{text(payload.body)}</Words>}
          {proposal.kind === "memory" && text(payload.content).trim() !== title && (
            <p dir="auto">{text(payload.content)}</p>
          )}
          {proposal.kind === "task" && text(payload.description) && (
            <Words label="Description">{text(payload.description)}</Words>
          )}
          {proposal.kind === "task" && steps.length > 0 && (
            <Words label="Checklist">
              {steps.map((s) => `${s.completed ? "Done: " : ""}${text(s.text)}`).join("\n")}
            </Words>
          )}
        </>
      )}
      <output>{said || (fresh && status === "pending" && !editing ? changed ? "Shall I make this change?" : "Shall I add this?" : states[status])}</output>
      {status === "pending" && !editing && (
        <div className="line">
          <Accept data-proposal-accept onClick={() => guard && before ? confirm(before) : run(() => decide("accept"))}>
            {before && !guard ? "Confirm acceptance" : "Accept"}
          </Accept>
          <Action onClick={() => edit(true)}>Edit</Action>
          <Action onClick={() => run(() => decide("reject"))}>Reject</Action>
        </div>
      )}
      {status === "accepted" && undoUntil !== null && undoUntil > now && (
        <div className="line">
          <Action onClick={() => run(() => decide("undo"))}>Undo</Action>
        </div>
      )}
      </section>
    </Surface>
  );
}
