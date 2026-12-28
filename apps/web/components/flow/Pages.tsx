import { parseTempoBlocks, projectPageText } from "@tempo/utils";
import { Eye, FileText, LayoutTemplate } from "lucide-react";
import { Blocks, PageLinks } from "./editor/Blocks";
import { PageCoach } from "./editor/PageCoach";
import { dateWords, taskDay } from "@/lib/projects/board";
import { callFlow } from "@/lib/insforge/flow/operations";
import { useEffect, useRef, createContext, useContext, useLayoutEffect, useMemo, useState } from "react";
import type { Timer } from "./Life";
import type { CaptureDraft } from "./Capture";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { newTaskBlock, tempoFence } from "@/lib/editor/markdown-model";
import { fail, type Period, type Row, reason, uuid, validId } from "@/lib/insforge/flow/contract";
import { isoMonday, shift, validDay, week } from "@/lib/insforge/flow/dates";
import { emptyPage, independent, mergeTaskChanges, toggleBlock, uniqueTaskIds } from "@/lib/insforge/flow/markdown";
import { tabSessionStore, TASK_DRAFT_TTL_MS } from "@/lib/task-draft-session";
import { templatePageDraft } from "@/lib/template-pages";
import {
  Area,
  Button,
  Empty,
  Field,
  Form,
  Links,
  Missing,
  Remove,
  Select,
  Sheet,
  To,
  useFlow,
  value,
} from "./ui";

type Note = Row<"notes">;
type PageDraft = {
  title: string;
  body: string;
  inline: string;
  base: { title: string; body: string; schedule?: string };
  fields?: Record<string, string>;
};
export type SessionDrafts = {
  flush(): void;
  clear(): void;
  capture?: CaptureDraft;
  focus?: Timer;
  pages: Map<string, PageDraft>;
};
const draftKey = "tempo:flow:tab:v1";

function isTimer(value: Timer) {
  if (!value || !Number.isSafeInteger(value.startedAt) || value.startedAt < 0) return false;
  const end = value.pausedAt ?? Date.now();
  return (
    Number.isSafeInteger(end) && end <= Date.now() &&
    Number.isSafeInteger(value.pausedMs) && value.pausedMs >= 0 &&
    end - value.startedAt >= value.pausedMs &&
    (value.stopped === undefined || (value.stopped === true && value.pausedAt != null)) &&
    (value.label === null || (typeof value.label === "string" && value.label.length <= 120)) &&
    (value.taskId === null || (typeof value.taskId === "string" && validId(value.taskId)))
  );
}

function isCapture(value: CaptureDraft) {
  return (
    typeof value?.text === "string" &&
    typeof value.keep === "boolean" &&
    typeof value.saved === "boolean" &&
    typeof value.noteId === "string" && validId(value.noteId) &&
    typeof value.planDay === "string" && validDay(value.planDay) &&
    Array.isArray(value.rows) &&
    value.rows.every((row) =>
      typeof row?.id === "string" && validId(row.id) &&
      typeof row.title === "string" && typeof row.sourceLine === "string" &&
      (row.decision === "drop" || row.decision === "keep")
    )
  );
}

// Follow the task form's two-hour tab policy. Never persist practice data.
// Read only after the account has been verified. Store edits, never credentials.
export function openDrafts(owner: string | null): SessionDrafts {
  const store = owner ? tabSessionStore() : null;
  let previous = "";
  const drafts: SessionDrafts = {
    pages: new Map(),
    flush() {
      if (!store) return;
      try {
        if (!drafts.focus && !drafts.capture && !drafts.pages.size) {
          store.removeItem(draftKey);
          previous = "";
          return;
        }
        const data = JSON.stringify({ focus: drafts.focus, capture: drafts.capture, pages: [...drafts.pages] });
        if (previous === data) return;
        store.setItem(draftKey, JSON.stringify({ owner, savedAt: Date.now(), data }));
        previous = data;
      } catch {
        // Keep the in-memory copy and unload warning if storage is unavailable.
      }
    },
    clear() {
      drafts.focus = undefined;
      drafts.capture = undefined;
      drafts.pages.clear();
      drafts.flush();
    },
  };
  if (!store) return drafts;
  try {
    const raw = store.getItem(draftKey);
    if (!raw) return drafts;
    const { owner: id, savedAt, data } = JSON.parse(raw);
    const age = Date.now() - savedAt;
    if (owner !== id || !Number.isSafeInteger(savedAt) || age < 0 || age >= TASK_DRAFT_TTL_MS) {
      drafts.clear();
      return drafts;
    }
    const { capture, pages, focus } = JSON.parse(data);
    if (isTimer(focus)) drafts.focus = focus;
    if (capture && isCapture(capture)) drafts.capture = capture;
    if (Array.isArray(pages)) {
      for (const entry of pages) {
        if (!Array.isArray(entry)) continue;
        const [scope, page] = entry;
        if (
          typeof scope === "string" && typeof page?.title === "string" &&
          typeof page.body === "string" && typeof page.inline === "string" &&
          typeof page.base?.title === "string" && typeof page.base.body === "string" &&
          (page.fields == null || (typeof page.fields === "object" &&
            Object.values(page.fields).every((v) => typeof v === "string")))
        ) drafts.pages.set(scope, page);
      }
    }
    previous = data;
  } catch {
    // Invalid tab data must never prevent access to the saved page.
    drafts.clear();
  }
  return drafts;
}

export const Drafts = createContext<SessionDrafts | null>(null);
// Named scopes keep a quick task, task edit, event and block separate even
// when the page editor is also mounted. Reuse its tab lifetime and exit guard.
export function usePlannerText(
  scope: string,
  title = "",
  body = "",
  defaults: Record<string, string> = {}
) {
  const drafts = useContext(Drafts);
  // Quick add is mounted in both Tasks and Today. Signal a confirmed
  // refresh to other visible windows without transmitting any row data.
  const { rows, mock } = useFlow();
  const previous = useRef(rows.tasks);
  useEffect(() => {
    const changed = previous.current !== rows.tasks;
    previous.current = rows.tasks;
    if (!changed || mock || scope !== "add:inbox" || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("tempo-page-tasks");
    channel.postMessage("refresh");
    channel.close();
  }, [scope, mock, rows.tasks]);
  const key = "form:" + scope;
  const [edit, set] = useState(() => drafts?.pages.get(key));
  const [restored, show] = useState(Boolean(edit));
  const schedule = JSON.stringify(defaults);
  const fields = { ...defaults, ...edit?.fields };
  const conflict = edit && (
    edit.base.title !== title || edit.base.body !== body ||
    (edit.base.schedule !== undefined && edit.base.schedule !== schedule)
  );

  function write(nextTitle: string, nextBody: string, nextFields = fields) {
    const changed = Object.keys(defaults).some((key) => nextFields[key] !== defaults[key]);
    const next = nextTitle !== title || nextBody !== body || changed
      ? { title: nextTitle, body: nextBody, base: { title, body, schedule }, inline: "", fields: nextFields }
      : undefined;
    if (next) drafts?.pages.set(key, next);
    else drafts?.pages.delete(key);
    drafts?.flush();
    set(next);
    show(false);
  }

  const clear = () => write(title, body, defaults);
  const change = (patch: Record<string, string>) =>
    write(edit?.title ?? title, edit?.body ?? body, { ...fields, ...patch });
  return {
    clear,
    change,
    fields,
    field: (name: string) => ({
      value: fields[name] ?? defaults[name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => change({ [name]: e.target.value }),
    }),
    title: {
      value: edit?.title ?? title,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        write(e.target.value, edit?.body ?? body),
    },
    description: {
      value: edit?.body ?? body,
      onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
        write(edit?.title ?? title, e.target.value),
    },
    notice: restored && edit && (
      <div className="line">
        <output>Restored unsaved text. Check the other fields before saving.</output>
        <Button onClick={clear}>Discard draft</Button>
      </div>
    ),
    review: conflict && (
      <section>
        <h3>The saved text changed</h3>
        <p>Saved</p>
        <p dir="auto">{title}</p>
        <p dir="auto">{body}</p>
        {Object.keys(defaults).length > 0 && <p>{Object.values(defaults).join(" · ")}</p>}
        <p>Your draft</p>
        <p dir="auto">{edit.title}</p>
        <p dir="auto">{edit.body}</p>
        {edit.fields && <p>{Object.values(edit.fields).join(" · ")}</p>}
        <Button onClick={() => write(edit.title, edit.body)}>Keep my draft</Button>
        <Button onClick={clear}>Use saved text</Button>
      </section>
    ),
  };
}

export function Prose({
  body,
  change,
  tick,
  blocks,
  noteId,
}: {
  noteId?: string;
  blocks?: boolean;
  body: string;
  change?: (body: string) => void;
  tick?: (id: string) => void;
}) {
  const { rows } = useFlow();
  if (blocks && change) return <Blocks noteId={noteId} body={body} change={change} tick={tick} />;
  return (
    <div className="stack">
      {parseTempoBlocks(body).map((s, i) => {
        if (s.kind === "broken")
          return (
            <p key={i}>
              This block needs repair. Its original content will be kept.
            </p>
          );
        if (s.kind === "markdown")
          return change ? (
            <Area
              key={i}
              label="Markdown"
              value={s.source}
              onChange={(e) =>
                change(
                  body.slice(0, s.start) +
                    e.target.value +
                    (s.end < body.length && !e.target.value.endsWith("\n") ? "\n" : "") +
                    body.slice(s.end)
                )
              }
            />
          ) : (
            <div key={i} className="prose" dir="auto">
              <Markdown
                remarkPlugins={[remarkGfm]}
                skipHtml
                disallowedElements={["img"]}
                unwrapDisallowed
                components={{
                  h1: ({ children }) => <h2>{children}</h2>,
                  a: ({ href, children }) => {
                    const id = /^\/notes\/([^/#?]+)(?:#.*)?$/.exec(href ?? "")?.[1];
                    const linked = id && rows.notes?.find((n) => n._id === id);
                    return linked ? (
                      <To className="text" screen="page" id={linked._id}>{linked.title}</To>
                    ) : <>{children}</>;
                  },
                }}
              >
                {s.source}
              </Markdown>
            </div>
          );
        const b = s.block;
        if (b.type === "page-meta") return null;
        if (b.type === "template")
          return (
            <h3 key={b.id} dir="auto">
              {b.data.name}
            </h3>
          );
        return (
          <label key={b.id} dir="auto" data-tempo={JSON.stringify(b)}>
            <input
              type="checkbox"
              checked={b.data.status === "done"}
              disabled={!tick}
              onChange={() => tick?.(b.id)}
            />
            {b.data.title}
          </label>
        );
      })}
    </div>
  );
}
// The shell reloads its rows after writes. On return from another tab read
// the current note again, bringing the daily task list along with it.
function usePageSnapshot(note: Note | undefined, daily: boolean) {
  const { rows, client, uid, mock, readPlannedTasks } = useFlow();
  const noteId = note?._id;
  const [snapshot, update] = useState<{
    base: typeof rows;
    note?: Note;
    tasks?: Row<"tasks">[];
    failed?: boolean;
  }>();
  useEffect(() => {
    let generation = 0;
    async function read(foreground: boolean) {
      const current = ++generation;
      try {
        const [notes, tasks] = await Promise.all([
          foreground ? client.list(uid, "notes") : rows.notes,
          daily ? readPlannedTasks() : undefined,
        ]);
        if (generation === current)
          update({ base: rows, note: notes.find(n => n._id === noteId), tasks });
      } catch {
        if (generation === current) update({ base: rows, failed: true });
      }
    }
    function refresh() {
      if (!mock && !document.hidden) void read(true);
    }
    if (daily && !rows.tasks) void read(false);
    const channel = !mock && typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel("tempo-page-tasks") : undefined;
    if (channel) channel.onmessage = () => { void read(true); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      generation++;
      channel?.close();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [rows, client, uid, mock, noteId, daily, readPlannedTasks]);
  const active = snapshot?.base === rows ? snapshot : undefined;
  return { note: active?.note ?? note, tasks: active?.tasks ?? rows.tasks, failed: active?.failed };
}

function hasInlineTask(body: string) {
  return parseTempoBlocks(body).some(p => p.kind === "valid" && p.block.type === "task");
}

export function MarkdownEditor({
  note: loaded,
  period,
  date,
}: {
  note?: Note;
  period?: "daily" | "weekly";
  date?: string;
}) {
  const { update, create, run, go, remove, client, uid, mock, day, cal } = useFlow();
  const drafts = useContext(Drafts);
  const { note, tasks, failed } = usePageSnapshot(loaded, period === "daily");
  const scope = period ? `${period}:${date}` : `page:${note?._id}`;
  const [initial] = useState(() => {
    const draft = drafts?.pages.get(scope);
    const source = note?.body ?? "";
    const base = {
      title: note?.title ?? date ?? "",
      body: source,
    };
    return { base, draft };
  });
  const [title, name] = useState(initial.draft?.title ?? initial.base.title);
  const [raw, set] = useState(() => initial.draft
    ? mergeTaskChanges(initial.draft.base.body, initial.base.body, initial.draft.body)
    : initial.base.body);
  // Give the editor and both save paths the same ids, even if the first
  // action on a legacy page is ticking the second copy.
  const body = useMemo(() => uniqueTaskIds(raw), [raw]);
  const [saved, markSaved] = useState(initial.base);
  const [preview, show] = useState(false);
  const [inline, write] = useState(initial.draft?.inline ?? "");
  const [conflict, resolveConflict] = useState(() => {
    const prior = initial.draft?.base;
    return !!prior && (prior.body !== initial.base.body || prior.title !== initial.base.title);
  });
  // Only react to a new snapshot, never to the old props between saving
  // locally and the shell completing its follow-up read.
  const seen = useRef(note);
  useLayoutEffect(() => {
    if (!note || seen.current === note) return;
    seen.current = note;
    if (note.body === saved.body && note.title === saved.title) return;
    const clean = body === saved.body && title === saved.title;
    if (!clean && (note.title !== saved.title ||
        mergeTaskChanges(saved.body, note.body, saved.body) !== note.body)) {
      resolveConflict(true);
    }
    name(clean ? note.title : title);
    set(clean ? note.body : mergeTaskChanges(saved.body, note.body, body));
    markSaved({ title: note.title, body: note.body });
  }, [note, saved, body, title]);
  const [tooLong, warn] = useState(false);
  useLayoutEffect(() => {
    if (!drafts || conflict) return;
    if (title !== saved.title || body !== saved.body || inline) {
      drafts.pages.set(scope, { title, body, inline, base: saved });
    } else {
      drafts.pages.delete(scope);
    }
    drafts.flush();
  }, [drafts, scope, title, body, inline, saved, conflict]);
  const plain = parseTempoBlocks(body).every(part => part.kind === "markdown");
  const [winner, found] = useState<Note>();
  const dayTasks = period === "daily" && date && tasks && <DayTasks date={date} tasks={tasks} />;
  if (conflict) {
    return (
      <section>
        {dayTasks}
        <p>This page changed while you were away. Your draft is still here.</p>
        <h2>{saved.title}</h2>
        <Prose body={saved.body} />
        <h2>{title}</h2>
        <Prose body={body} />
        <Button onClick={() => resolveConflict(false)}>Continue editing my draft</Button>
        <Button onClick={() => {
          name(saved.title);
          set(saved.body);
          resolveConflict(false);
        }}>Use the saved page</Button>
      </section>
    );
  }
  if (winner)
    return (
      <>
        <p>
          A page already exists. Open it to review your draft.
        </p>
        <To screen="page" id={winner._id} />
        <Prose body={body} />
      </>
    );
  function taskInput(next: string) {
    if (mock || ![next, saved.body].some(hasInlineTask)) return;
    if (!note) {
      if (period !== "weekly" || !date) return;
      return { date, title, body: next, before: "", ...cal.onlyDay(day) };
    }
    return {
      noteId: note._id, title, body: next, before: saved.body,
      ...cal.onlyDay(note.pageType === "daily" && note.date ? note.date : day),
    };
  }
  function save(next: string) {
    const input = taskInput(next);
    const oversized = !!input && new TextEncoder().encode(
      JSON.stringify({ ...input, op: note ? "save_tasks" : "create_week" })
    ).length > 512 * 1024;
    warn(oversized);
    if (oversized) return;
    run(() => persist(next, input), () => {
      markSaved({ title, body: next });
      set(current => current === raw ? next : mergeTaskChanges(body, next, current));
    });
  }
  async function persist(next: string, input: ReturnType<typeof taskInput>) {
    if (!title.trim() || parseTempoBlocks(next).some(part =>
      part.kind === "broken" && part.errorCode === "duplicate_id"
    )) return fail("validation");
    if (note && input) return callFlow("pages", "save_tasks", input);
    if (note) return update("notes", note._id, { body: next, title });
    try {
      if (input) return await callFlow("pages", "create_week", input);
      return await create("notes", {
        title,
        body: next.trim() ? next : emptyPage(period ?? "plain", date),
        date,
        pageType: period,
        periodType: period,
      });
    } catch (e) {
      if (reason(e) !== "conflict") throw e;
      const other = (await client.list(uid, "notes")).find(
        (n) => n.pageType === period && n.date === date
      );
      if (!other) throw e;
      found(other);
      throw e;
    }
  }
  return (
    <>
      {failed && <p role="alert">Couldn’t refresh this page. Reload to try again.</p>}
      {dayTasks}
      {tooLong && <p role="alert">This page is too long to save in one go. Your draft is still here. Copy some text to another page, then try saving again.</p>}
      <div className="editor-head">
        <Field
          label="Title"
          required
          value={title}
          onChange={(e) => name(e.target.value)}
        />
        <div className="line">
          <Button aria-pressed={preview} onClick={() => show(!preview)}>
            {preview ? "Edit" : "Preview"}
          </Button>
          <Button
            className="primary"
            onClick={() => save(body)}
          >
            Save page
          </Button>
        </div>
      </div>
      {(title !== saved.title || body !== saved.body) && <output>Unsaved changes</output>}
      <Prose blocks noteId={note?._id}
        body={body}
        change={preview ? undefined : set}
        tick={(id) => save(toggleBlock(body, id))}
      />
      {note && <PageLinks id={note._id} body={body} change={preview ? undefined : set} />}
      {note && !plain && (
        <p>Coach drafts are unavailable here because rewriting the page could remove Tempo blocks.</p>
      )}
      {note && plain && <PageCoach key={note._id} noteId={note._id}
        dirty={body !== saved.body || title !== saved.title || !!inline}
        onText={text => { set(text); markSaved({ title, body: text }); }} />}
      {!preview && (
        <div className="line">
          <Field
            label="Inline task"
            maxLength={500}
            value={inline}
            onChange={(e) => write(e.target.value)}
          />
          <Button
            disabled={!inline.trim()}
            onClick={() => {
              set(`${body}\n${tempoFence(newTaskBlock(inline.trim()))}\n`);
              write("");
            }}
          >
            Insert
          </Button>
        </div>
      )}
      {note && !period && note.pageType !== "project" && (
        <div className="line">
          <Button
            onClick={() =>
              run(() =>
                create("templates", { name: title, body, periodType: note.periodType ?? "none" })
              )
            }
          >
            Save as template
          </Button>
          <Button
            className="remove"
            onClick={() =>
              run(
                () => remove("notes", note._id),
                () => {
                  drafts?.pages.delete(scope);
                  drafts?.flush();
                  go("notes");
                }
              )
            }
          >
            Remove
          </Button>
        </div>
      )}
    </>
  );
}
function DayTasks({ date, tasks }: { date: string; tasks: Row<"tasks">[] }) {
  const { cal, day, run, tick } = useFlow();
  const today = tasks.filter(task => task.status !== "cancelled" && taskDay(task, day, cal).day === date);
  if (!today.length) return null;
  return (
    <section>
      <h2>Tasks for this day</h2>
      {today.map(task => (
        <label key={task._id} className="row" onMouseDown={event => {
          // Keep the text selection live while a pointer tick is saving.
          if (document.activeElement?.matches(".milkdown .ProseMirror")) event.preventDefault();
        }}>
          <input type="checkbox" checked={task.status === "done"} onChange={() => run(() => tick(task))} />
          <bdi>{task.title}</bdi>
          {task.dueAt != null && cal.dueDay(task) !== date && (
            <small>{dateWords({ dueAt: task.dueAt, dueOn: task.dueOn, today: day, cal, compact: "list" })}</small>
          )}
        </label>
      ))}
    </section>
  );
}

function UnopenedDayTasks({ date }: { date: string }) {
  const { tasks, failed } = usePageSnapshot(undefined, true);
  if (failed) return <p role="alert">Couldn’t load tasks for this day.</p>;
  return tasks ? <DayTasks date={date} tasks={tasks} /> : null;
}

function PeriodPage({ period }: { period: "daily" | "weekly" }) {
  const { id, day, rows, mock, run } = useFlow();
  const [date, set] = useState(period === "weekly" ? (isoMonday(id) ?? week(day)) : day);
  const opening = useRef("");
  const diff = period === "weekly" ? 7 : 1;
  const note = rows.notes.find((n) => n.pageType === period && n.date === date);
  const needsDaily = !mock && period === "daily" && !note;
  useEffect(() => {
    if (!needsDaily || date !== day || opening.current === date) return;
    opening.current = date;
    run(() => callFlow("pages","open_daily",{ date }));
  }, [date, day, needsDaily, run]);
  return (
    <>
      <div className="line period-nav">
        <Button onClick={() => set(shift(date, -diff))}>Previous</Button>
        <bdi>{date}</bdi>
        <Button onClick={() => set(shift(date, diff))}>Next</Button>
      </div>
      {needsDaily && <UnopenedDayTasks date={date} />}
      {needsDaily ? <Button onClick={() => run(() => callFlow("pages","open_daily",{ date }))}>
        Open daily page
      </Button> : <MarkdownEditor key={date} note={note} date={date} period={period} />}
    </>
  );
}
export function Pages() {
  const { screen, rows, id, remove, create, day, go, run, update } = useFlow();
  const [query, set] = useState("");
  const [peek, preview] = useState<Note>();
  const closing = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!peek) opener.current?.focus({ preventScroll: true });
  }, [peek]);
  useEffect(() => {
    if (!peek) return;
    let timer: number | undefined;
    const close = () => {
      // Keep Close above the rows for the second tap of a double click.
      if (closing.current) timer = window.setTimeout(() => preview(undefined), 300);
      else preview(undefined);
    };
    window.addEventListener("popstate", close);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", close);
    };
  }, [peek]);
  const reflection = usePlannerText("new-reflection");
  if (screen === "daily" || screen === "weekly") return <PeriodPage period={screen} />;
  if (screen === "page") {
    const note = rows.notes.find((n) => n._id === id);
    return note ? <MarkdownEditor note={note} /> : <Missing back="notes" />;
  }
  if (screen !== "journal" && screen !== "notes") return <Templates key={screen + id} />;
  const journal = screen === "journal";
  const notes = rows.notes
    .filter(
      (n) =>
        (!journal || n.pageType === "journal") &&
        `${n.title} ${projectPageText(n.body).searchText}`
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())
    )
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt);
  return (
    <>
      {journal ? (
        <Form
          className="paper"
          label="Add reflection"
          after={reflection.clear}
          submit={async (d) =>
            go(
              "page",
              await create("notes", {
                title: value(d, "title") || day,
                date: day,
                pageType: "journal",
                body: value(d, "body"),
              })
            )
          }
        >
          {reflection.notice}
          <Field label="Title" name="title" placeholder={day} {...reflection.title} />
          <Area required name="body" label="Reflection" {...reflection.description} />
        </Form>
      ) : (
        <Links primary="newPage" to={["newPage", "daily", "weekly", "journal", "templates"]} />
      )}
      <Field
        type="search"
        label="Search pages"
        value={query}
        onChange={(e) => set(e.target.value)}
      />
      {!notes.length && <Empty />}
      {notes.map((n) => (
        <div className="row note-row" key={n._id}>
          <To className="grow text" screen="page" id={n._id}>
            <FileText size={20} aria-hidden="true" />
            <span>
              <bdi>{n.title}</bdi>
              <small dir="auto">{projectPageText(n.body).searchText.slice(0, 90)}</small>
            </span>
          </To>
          <Button aria-label={`Preview ${n.title}`} aria-haspopup="dialog" onClick={event => {
            closing.current = false;
            opener.current = event.currentTarget;
            history.pushState({ pagePreview: n._id }, "");
            preview(n);
          }}>
            <Eye size={18} aria-hidden="true" />
          </Button>
          {journal ? (
            <small>{n.date}</small>
          ) : (
            <>
              <Button
                aria-pressed={!!n.pinned}
                onClick={() => run(() => update("notes", n._id, { pinned: !n.pinned }))}
              >
                {n.pinned ? "Unpin" : "Pin"}
              </Button>
              <Remove onClick={() => remove("notes", n._id)} />
            </>
          )}
        </div>
      ))}
      {peek && (
        <Sheet label={peek.title} close={() => {
          if (closing.current) return;
          closing.current = true;
          history.back();
        }}>
          <div className="page-preview"><Prose body={peek.body} /></div>
          <To screen="page" id={peek._id}>Open page</To>
        </Sheet>
      )}
    </>
  );
}
function Templates() {
  const { screen, rows, id, draft, setDraft, go, day, create, run, mock, cal } = useFlow();
  const [title, name] = useState("");
  const [text, set] = useState("");
  const [attempt, remember] = useState<{
    attemptId: string; title: string; body: string; before: string; dueOn: string; dueAt: number;
  }>();
  const blank = usePlannerText("new-page");
  if (screen === "sketch")
    return (
      <>
        <Area
          label="One heading per line"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <Button
          className="primary"
          disabled={!text.trim()}
          onClick={() => {
            setDraft(
              text
                .split("\n")
                .filter((s) => s.trim())
                .map((s) => `## ${s.trim()}`)
                .join("\n\n")
            );
            go("builder");
          }}
        >
          Open builder
        </Button>
      </>
    );
  if (screen === "builder") return <Builder draft={draft} />;
  if (screen === "editor") {
    const template = rows.templates.find((r) => r._id === id);
    return template ? (
      <Builder template={template} draft={template.body} />
    ) : (
      <Missing back="templates" />
    );
  }
  const library = [
    {
      _id: "daily",
      name: "Daily check-in",
      body: "## {{weekday}} · {{date}}\n\nOne small priority",
    },
    {
      _id: "weekly",
      name: "Weekly reset",
      body: "## Week {{week}}\n\nWhat can wait?",
    },
    {
      _id: "reflection",
      name: "Reflection",
      body: "## {{date}}\n\nWhat helped?",
    },
    ...rows.flow_items.filter((m) => m.enabled).map((m) => ({ ...m, name: m.title })),
    ...rows.templates,
  ];
  if (screen === "run") {
    const template = library.find((r) => r._id === id);
    if (!template) return <Missing back="templates" />;
    const page = attempt ?? templatePageDraft(template, { title, isoDate: day });
    return (
      <>
        <Field
          label="Page title"
          readOnly={!!attempt}
          placeholder={page.title}
          value={title}
          onChange={(e) => name(e.target.value)}
        />
        {attempt && <output>
          Retrying uses the original title and date ({attempt.dueOn}). You can edit the page once it opens.
        </output>}
        <Prose body={page.body} />
        <Button
          className="primary"
          onClick={() =>
            run(async () => {
              const input = attempt ?? {
                attemptId: uuid(), title: page.title, body: independent(page.body), before: "", ...cal.onlyDay(day),
              };
              remember(input);
              const id = mock
                ? await create("notes", { title: input.title, body: input.body, pageType: "plain" })
                : (await callFlow<{ noteId: string }>("pages", "from_template", input)).noteId;
              remember(undefined);
              go("page", id);
            })
          }
        >
          Create page
        </Button>
      </>
    );
  }
  return (
    <>
      {screen === "newPage" ? (
        <Form
          className="line"
          label="Start blank"
          after={blank.clear}
          submit={async (d) =>
            go(
              "page",
              await create("notes", {
                title: value(d, "title"),
                body: "",
                pageType: "plain",
              })
            )
          }
        >
          {blank.notice}
          <Field name="title" required label="Title" {...blank.title} />
        </Form>
      ) : (
        <Links primary="builder" to={["builder", "sketch", "modules"]} />
      )}
      {screen === "newPage" && <PageCoach />}
      <h2>Preview a template</h2>
      <div className="collection">
        {library.map((item) => (
          <section className="template-tile" key={item._id}>
            <To className="text tile-title" screen="run" id={item._id}>
              <LayoutTemplate size={20} aria-hidden="true" />
              <bdi>{item.name}</bdi>
            </To>
            <p className="quiet" dir="auto">
              {projectPageText(item.body).searchText.slice(0, 120)}
            </p>
            {"periodType" in item && <To screen="editor" id={item._id} />}
          </section>
        ))}
      </div>
    </>
  );
}
function Builder({ draft, template }: { draft: string; template?: Row<"templates"> }) {
  const { create, update, remove, go, setDraft, run, day } = useFlow();
  const [body, set] = useState(draft);
  const [name, title] = useState(template?.name ?? "");
  const [preview, show] = useState(false);
  const done = () => {
    setDraft("");
    go("templates");
  };
  return (
    <>
      <Form
        className="builder"
        after={done}
        submit={(d) => {
          if (!body.trim()) return fail("validation");
          const data = { name, body, periodType: value(d, "period") as Period };
          return template ? update("templates", template._id, data) : create("templates", data);
        }}
      >
        <Field
          label="Name"
          value={name}
          onChange={(e) => title(e.target.value)}
          required
        />
        <Select
          label="Period"
          name="period"
          defaultValue={template?.periodType}
          items={{
            none: "None",
            daily: "Daily",
            weekly: "Weekly",
            monthly: "Monthly",
          }}
        />
        <Button onClick={() => show(!preview)}>
          {preview ? "Edit" : "Preview"}
        </Button>
        <Prose
          body={
            preview
              ? templatePageDraft({ name, body }, { title: name, isoDate: day }).body
              : body
          }
          change={preview ? undefined : set}
        />
        {!preview && <BlockMenu body={body} set={set} />}
      </Form>
      {template && (
        <Button
          className="remove"
          onClick={() => run(() => remove("templates", template._id), done)}
        >
          Remove
        </Button>
      )}
    </>
  );
}

// The builder works on the draft only. Preserve opaque or damaged fences verbatim.
function BlockMenu({ body, set }: { body: string; set: (body: string) => void }) {
  const parts = parseTempoBlocks(body).flatMap((segment) => {
    if (segment.kind !== "markdown") {
      const editable = segment.kind === "valid" && segment.block.type !== "page-meta";
      return [{ source: segment.source, editable, label: "Tempo block" }];
    }
    const chunks = /```|~~~/.test(segment.source)
      ? [segment.source]
      : segment.source.split(/(?=^#{1,6} )/m);
    return chunks.map((source) => ({
      source,
      editable: !!source.trim(),
      label: source.trim().split("\n")[0].slice(0, 48),
    }));
  });
  const indices = parts.flatMap((part, index) => (part.editable ? [index] : []));
  if (!indices.length) return null;
  function change(index: number, delta: number) {
    const sources = parts.map((p) => p.source);
    const here = indices[index],
      there = indices[index + delta];
    if (delta === 0) {
      if (!confirm("Remove this block from the draft?")) return;
      sources[here] = "";
    } else {
      if (there === undefined) return;
      [sources[here], sources[there]] = [sources[there], sources[here]];
      for (const i of [here, there]) {
        if (i < parts.length - 1 && !sources[i].endsWith("\n")) sources[i] += "\n";
      }
    }
    set(sources.join(""));
  }
  return (
    <details className="block-menu">
      <summary>Arrange blocks</summary>
      {indices.map((i, index) => (
        <div className="row" key={i}>
          <bdi className="grow">{parts[i].label}</bdi>
          <Button disabled={!index} onClick={() => change(index, -1)}>
            Move up
          </Button>
          <Button disabled={index === indices.length - 1} onClick={() => change(index, 1)}>
            Move down
          </Button>
          <Button className="remove" onClick={() => change(index, 0)}>
            Delete
          </Button>
        </div>
      ))}
    </details>
  );
}
