import { useRemovalRows } from "./Removal";
import { AnswerText, Help } from "@/components/coach-crisis/Help";
import { crisis } from "@/lib/ai/crisis";
import { line } from "@/lib/ai/dose";
import { EditHistory } from "./EditHistory";
import { RecentlyRemoved } from "./RecentlyRemoved";
import { reconcile, type TextVersion } from "@/lib/insforge/flow/two-edits";
import { PageCover } from "./PageCover";
import { Spoken } from "@/components/ear/Ear";
import { PageSpeak } from "@/components/ear/PageSpeak";
import { dictation } from "@/lib/ear/on";
import { parseTempoBlocks, projectPageText } from "@tempo/utils";
import { Eye, FileText, LayoutTemplate } from "lucide-react";
import { Blocks, PageLinks } from "./editor/Blocks";
import { PageCoach } from "./editor/PageCoach";
import { HelpFirst } from "./HelpFirst";
import { findDanger } from "@/lib/ai/help-scan";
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
import { look, lookIn, opens, put, signOutNote, UNREADABLE } from "@/lib/self/look";
import { dropOld, enteredUnder, IN_DOUBT, leftSince } from "@/lib/self/discard";
import { templatePageDraft } from "@/lib/template-pages";
import {
  Area,
  Button,
  Empty,
  Field,
  Form,
  Links,
  Missing,
  Select,
  Sheet,
  To,
  useFlow,
  value,
} from "./ui";
import SendTask from "../parts/sendtask/Door";
import { atTags, atText } from "../parts/links/Door";

type Note = Row<"notes">;
type PageDraft = {
  periodKey?: string;
  fresh?: boolean;
  pageId?: string;
  title: string;
  body: string;
  inline: string;
  base: { title: string; body: string; schedule?: string };
  fields?: Record<string, string>;
  /** The sign-out note it was written under. See lib/self/discard.ts. */
  session?: string;
};
export type SessionDrafts = {
  readonly session?: string;
  kept?: boolean;
  flush(): void;
  /** Saved words that could not be judged yet. They are not shown and not written over. */
  unseen?: boolean;
  /** Looks again at what is unseen or in doubt. True when saved words have come, so the screen has to be drawn anew. */
  settle?(): boolean;
  clear(): void;
  capture?: CaptureDraft;
  focus?: Timer;
  pages: Map<string, PageDraft>;
  searches?: Map<string, string>;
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
      (row.day === undefined || typeof row.day === "string") &&
      (row.minutes === undefined || typeof row.minutes === "string") &&
      (row.decision === "drop" || row.decision === "keep")
    )
  );
}

// Follow the task form's two-hour tab policy. Never persist practice data.
// Read only after the account has been verified. Store edits, never credentials.
export function openDrafts(owner: string | null): SessionDrafts {
  const store = owner ? tabSessionStore() : null;
  let previous = "";
  let under = IN_DOUBT;
  let stored: string | undefined;
  let waiting = false;
  const drafts: SessionDrafts = {
    get session() {
      if (owner && under === IN_DOUBT) under = enteredUnder(owner);
      return (owner && under) || undefined;
    },
    pages: new Map(),
    searches: new Map(),
    flush() {
      if (!store || (owner && leftSince(owner, drafts.session))) return;
      if (waiting) {
        drafts.kept = false;
        return;
      }
      try {
        if (!drafts.focus && !drafts.capture && !drafts.pages.size && !drafts.searches?.size) {
          store.removeItem(draftKey);
          previous = "";
          return;
        }
        // Keep filters in the same account-bound tab record without treating them as unsaved work.
        const pages = [...drafts.pages];
        for (const [key, title] of drafts.searches ?? []) {
          if (!drafts.pages.has(key)) pages.push([key, { title, body: "", inline: "", base: { title: "", body: "" } }]);
        }
        const data = JSON.stringify({ focus: drafts.focus, capture: drafts.capture, pages });
        if (previous === data && stored === drafts.session && drafts.kept) return;
        const record = JSON.stringify({ owner, session: drafts.session, savedAt: Date.now(), data });
        if (!put("sessionStorage", draftKey, record)) {
          drafts.kept = false;
          return;
        }
        previous = data;
        stored = drafts.session;
        drafts.kept = true;
      } catch {
        drafts.kept = false;
        // Keep the in-memory copy and unload warning if storage is unavailable.
      }
    },
    settle() {
      const came = (waiting || !!drafts.unseen) && !!owner && signOutNote(owner) !== UNREADABLE;
      if (waiting) {
        restore();
        if (waiting) return false;
        drafts.flush();
      }
      if (came) drafts.unseen = false;
      if (stored === IN_DOUBT && drafts.session !== IN_DOUBT) drafts.flush();
      return came;
    },
    clear() {
      drafts.focus = undefined;
      drafts.capture = undefined;
      drafts.pages.clear();
      drafts.searches?.clear();
      drafts.flush();
    },
  };
  if (!store || !owner) return drafts;
  restore();
  return drafts;

  function restore() {
    if (!store || !owner) return;
    dropOld(owner);
    const raw = lookIn(store, draftKey);
    waiting = raw === UNREADABLE;
    if (!raw) return;
    try {
      const { owner: id, session, savedAt, data } = JSON.parse(raw);
      const age = Date.now() - savedAt;
      if (owner !== id || !Number.isSafeInteger(savedAt) || age < 0 || age >= TASK_DRAFT_TTL_MS) {
        if (drafts.pages.size) store.removeItem(draftKey);
        else drafts.clear();
        return;
      }
      // Its own mark decides, not the one this page was let in under.
      const open = opens(owner, session);
      waiting = open === UNREADABLE;
      if (waiting) return;
      if (!open) {
        store.removeItem(draftKey);
        return;
      }
      const { capture, pages, focus } = JSON.parse(data);
      if (isTimer(focus)) drafts.focus ??= focus;
      if (capture && isCapture(capture)) drafts.capture ??= capture;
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
          ) {
            // What was typed while these could not be read is newer.
            if (scope === "tempo:search" || scope.startsWith("form:search:")) {
              if (!drafts.searches?.has(scope)) drafts.searches?.set(scope, page.title);
              if (!page.body && !page.inline && !Object.keys(page.fields ?? {}).length) continue;
            }
            if (!drafts.pages.has(scope)) drafts.pages.set(scope, page);
          }
        }
      }
      previous = data;
      stored = session;
      if (session === IN_DOUBT && drafts.session !== IN_DOUBT) drafts.flush();
    } catch {
      // Invalid tab data must never prevent access to the saved page.
      if (drafts.pages.size) store.removeItem(draftKey);
      else drafts.clear();
    }
  }
}

/**
 * May this screen write its copy on the device? Not after a sign-out, and not over a copy that it has not shown yet.
 */
function mayWrite(owner: string, drafts: SessionDrafts | null, key: string, last?: string | null) {
  const open = opens(owner, drafts?.session);
  if (open && !drafts?.unseen) return true;
  const there = open === false ? UNREADABLE : look("localStorage", key);
  return there === "" || (!!there && there === last);
}

function rememberOpenDraft(owner: string, scope: string) {
  try {
    sessionStorage.setItem("tempo:open-draft", JSON.stringify({ owner, scope, path: location.pathname }));
  } catch { /* The editor also has an in-memory copy. */ }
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
  const { rows, mock, uid } = useFlow();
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
  // Only edits of existing rows need a device copy. Quick add and practice
  // drafts retain their tab lifetime.
  const device = !mock && /^(task|step|goal):(.+)$/.test(scope) && scope !== "goal:new"
    ? "tempo:planner:" + uid + ":" + key : "";
  const [edit, set] = useState(() => readPageDraft(drafts, key, device, uid));
  const lastWrite = useRef(edit && JSON.stringify(edit));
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
      ? { title: nextTitle, body: nextBody, base: { title, body, schedule }, inline: "", fields: nextFields, session: drafts?.session }
      : undefined;
    if (next && !mock) rememberOpenDraft(uid, key);
    if (device && mayWrite(uid, drafts, device, lastWrite.current)) {
      try {
        if (next) {
          lastWrite.current = JSON.stringify(next);
          put("localStorage", device, lastWrite.current);
        } else if (lastWrite.current && localStorage.getItem(device) === lastWrite.current) {
          localStorage.removeItem(device);
          lastWrite.current = undefined;
        }
      } catch { /* The tab still keeps a copy. */ }
    }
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
    write,
    fields,
    field: (name: string) => ({
      value: fields[name] ?? defaults[name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => change({ [name]: e.target.value }),
    }),
    writeTitle: (value: string, patch: Record<string, string>) =>
      write(value, edit?.body ?? body, { ...fields, ...patch }),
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
                  ...atTags,
                  h1: ({ children }) => <h2>{atText(children)}</h2>,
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
  const [unavailable, hide] = useState<string>();
  const drafts = useContext(Drafts);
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
        if (generation === current) {
          const currentNote = notes.find(n => n._id === noteId);
          if (!currentNote && noteId) hide(noteId);
          update({ base: rows, note: currentNote, tasks });
        }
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
    // Reconnecting must leave the ordinary two-device comparison to Save.
    function checkMove() {
      if (!noteId || mock || document.hidden || !navigator.onLine) return;
      void checkDraft(uid, { id: noteId }).then(status => {
        if (status.ordinary === false) hide(noteId);
      }).catch(() => { /* Keep the local edit until the next check. */ });
    }
    window.addEventListener("online", checkMove);
    const timer = noteId && !mock ? window.setInterval(() => {
      if ([...drafts?.pages.values() ?? []].some(draft => draft.pageId === noteId)) checkMove();
    }, 4000) : undefined;
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      generation++;
      channel?.close();
      window.clearInterval(timer);
      window.removeEventListener("online", checkMove);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [rows, client, uid, mock, noteId, daily, readPlannedTasks, drafts]);
  const active = snapshot?.base === rows ? snapshot : undefined;
  return { note: active?.note ?? note, missing: !!noteId && unavailable === noteId, tasks: active?.tasks ?? rows.tasks, failed: active?.failed };
}

function hasInlineTask(body: string) {
  return parseTempoBlocks(body).some(p => p.kind === "valid" && p.block.type === "task");
}

function readPageDraft(drafts: SessionDrafts | null, scope: string, storageKey: string, owner: string): PageDraft | undefined {
  const tab = drafts?.pages.get(scope);
  if (tab || !storageKey) return tab;
  try {
    const raw = look("localStorage", storageKey);
    const restored = JSON.parse(raw || "null");
    const open = opens(owner, restored?.session);
    if (drafts && (raw === UNREADABLE || (raw && open === UNREADABLE))) drafts.unseen = true;
    if (typeof restored?.body === "string" && typeof restored.title === "string" &&
      typeof restored.inline === "string" && typeof restored.base?.body === "string" &&
      typeof restored.base.title === "string" && open) return restored;
  } catch { /* Device storage may be unavailable. */ }
}

// Task sheets have no permanent URL. Find every stranded edit for this
// account on the list, even when the selection was lost with the tab.
export function RemovedDrafts({ kind }: { kind: "task" | "goal" }) {
  const { uid, mock, rows } = useFlow();
  const drafts = useContext(Drafts);
  const existing = new Set((kind === "task" ? rows.tasks : rows.goals).map(row => row._id));
  const prefix = "tempo:planner:" + uid + ":";
  const scopes = new Set(drafts?.pages.keys());
  if (!mock) {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(prefix)) scopes.add(key.slice(prefix.length));
      }
    } catch { /* Storage may be disabled. */ }
  }
  return <>{[...scopes].map(scope => {
    const [form, type, id] = scope.split(":");
    if (form !== "form" || (type !== kind && !(kind === "task" && type === "step")) ||
        !id || id === "new" || existing.has(id)) return null;
    const draft = readPageDraft(drafts, scope, mock ? "" : prefix + scope, uid);
    return draft && <section key={scope}>
      <p>This {kind} is unavailable. You can copy your draft from this device.</p>
      <Area label="Your draft" aria-label="Your draft" readOnly value={[draft.title, draft.body].filter(Boolean).join("\n\n")}
        onFocus={event => event.currentTarget.select()} />
    </section>;
  })}</>;
}

export function hasPageDraft(drafts: SessionDrafts | null, uid: string, note: Note) {
  const scopes = ["page:" + note._id];
  if (note.date) {
    const period = note.pageType + ":" + note.date;
    scopes.push(period, period + ":" + note._id, period + ":new");
  }
  if (drafts?.capture?.noteId === note._id) return true;
  try {
    return scopes.some(scope =>
      drafts?.pages.has(scope) || localStorage.getItem("tempo:page:" + uid + ":" + scope) !== null
    );
  } catch {
    // Leave the saved page in place until the device can check its drafts.
    return true;
  }
}

export function draftTarget(scope: string, draft: { pageId?: string; fresh?: boolean }) {
  const [kind, value, suffix] = scope.split(":");
  if (kind === "page" && validId(value)) return { id: value };
  if ((kind !== "daily" && kind !== "weekly") || !validDay(value) || draft.fresh) return;
  const id = draft.pageId ?? suffix;
  if (id && !validId(id)) return;
  return id ? { id } : { period: scope };
}

type DraftStatus = { ordinary: boolean; removed: boolean; moved: string | null };
function checkDraft(uid: string, target: NonNullable<ReturnType<typeof draftTarget>>) {
  return callFlow<DraftStatus>("pages", "private.draft", { ...target, account: uid });
}

export function pageDrafts(drafts: SessionDrafts | null, uid: string) {
  const prefix = "tempo:page:" + uid + ":";
  const scopes = new Set(drafts?.pages.keys());
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix)) scopes.add(key.slice(prefix.length));
    }
  } catch { /* Tab copies are still available. */ }
  return [...scopes].flatMap(scope => {
    const tab = drafts?.pages.get(scope);
    const key = prefix + scope;
    const device = readPageDraft(null, scope, key, uid);
    // Another tab may have saved a different ending under the same key.
    const copies = JSON.stringify(tab) === JSON.stringify(device) ? [tab] : [tab, device];
    const view = scope.startsWith("daily:") ? "Day view" : scope.startsWith("weekly:") ? "Week view" : "Page view";
    return copies.flatMap(draft => {
      if (!draft) return [];
      const target = draftTarget(scope, draft);
      if (!target) return [];
      const words = [draft.title, draft.body, draft.inline].filter(Boolean).join("\n\n");
      return [{
        scope, target, words, periodKey: draft.periodKey,
        key: scope + (draft === tab ? ":tab" : ":device"),
        source: tab && device && copies.length > 1
          ? view + (draft === tab ? " · this tab" : " · another tab") : view,
        check: () => checkDraft(uid, target),
        forget() {
          const saved = JSON.stringify(draft);
          if (device && JSON.stringify(readPageDraft(null, scope, key, uid)) === saved) localStorage.removeItem(key);
          if (JSON.stringify(drafts?.pages.get(scope)) === saved) {
            drafts?.pages.delete(scope);
            drafts?.flush();
          }
        },
      }];
    });
  });
}

function PrivateNotice() {
  return <section>
    <p>This page is now in Private. This device has unsaved words for it.</p>
    <To screen="tracking">Go to Focus &amp; time</To>
    <p>Choose “Private pages and log” there to see your words.</p>
  </section>;
}

function useDraftStatus(uid: string, target?: ReturnType<typeof draftTarget>) {
  const id = target?.id;
  const period = target?.period;
  const [status, set] = useState<DraftStatus | "failed">();
  useEffect(() => {
    if (!id && !period) return;
    let active = true;
    function read() {
      void checkDraft(uid, id ? { id } : { period: period! }).then(
        result => { if (active) set(result); },
        () => { if (active) set("failed"); }
      );
    }
    read();
    window.addEventListener("online", read);
    return () => { active = false; window.removeEventListener("online", read); };
  }, [id, period, uid]);
  return status;
}

export function DeviceWords({ draft, entry, finish, inPrivate = false }: {
  draft: ReturnType<typeof pageDrafts>[number];
  inPrivate?: boolean;
  entry?: { title: string };
  finish: (choice: "append" | "separate" | "discard") => void;
}) {
  const [confirm, ask] = useState(false);
  const [message, say] = useState("");
  const area = useRef<HTMLElement>(null);
  const label = inPrivate ? "Unsaved words" : "Your draft";
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.words);
      say("Copied");
    } catch {
      const field = area.current?.querySelector("textarea");
      field?.focus();
      field?.select();
      say("Text selected. Use Copy on your device.");
    }
  }
  return <section ref={area} className="grid min-w-0 gap-2">
    <h2>{inPrivate ? "Unsaved words on this device" : "Unsaved words from a removed page"}</h2>
    <p>{draft.source}</p>
    {!inPrivate && crisis(draft.words) && <p role="alert"><AnswerText text={line("emergency", draft.words)} /></p>}
    {entry && <p>Add these words to the end of “{entry.title}” or keep both as separate private pages.</p>}
    <Area label={label} aria-label={label} value={draft.words}
      readOnly autoComplete="off" spellCheck={false} onFocus={event => event.currentTarget.select()} />
    <Button onClick={copy}>Copy draft</Button>
    {message && <output>{message}</output>}
    {entry && <Button onClick={() => finish("append")}>Add to page</Button>}
    <Button onClick={() => finish("separate")}>{entry ? "Keep both" : inPrivate ? "Save as a new private page" : "Save as a new page"}</Button>
    {confirm ? <>
      <p>Discard the unsaved words on this device?</p>
      <Button onClick={() => ask(false)}>Cancel</Button>
      <Button onClick={() => finish("discard")}>Yes, discard</Button>
    </> : <Button onClick={() => ask(true)}>Discard draft</Button>}
  </section>;
}

function MissingPage({ pageId, scope, beside = false }: { pageId?: string; scope?: string; beside?: boolean }) {
  const { id: routeId, uid, mock, create, run } = useFlow();
  const id = pageId ?? routeId;
  const drafts = useContext(Drafts);
  const [, refresh] = useState(0);
  const local = mock && drafts?.pages.get(scope ?? "page:" + id);
  const copies = mock ? [] : pageDrafts(drafts, uid).filter(copy => copy.target.id === id);
  const checked = useDraftStatus(uid, copies.length ? { id } : undefined);
  if (copies.length && !checked) return <output>Checking page…</output>;
  if (copies.length && checked && checked !== "failed" && checked.ordinary === false) return <PrivateNotice />;
  return (
    <>
      {local && <section>
        <p>This page is unavailable. You can copy your draft from this device.</p>
        <Area label="Your draft" aria-label="Your draft" readOnly
          value={[local.title, local.body, local.inline].filter(Boolean).join("\n\n")}
          onFocus={event => event.currentTarget.select()} />
      </section>}
      {copies.length > 0 && (checked && checked !== "failed" && checked.removed === true
        ? copies.map(copy => <DeviceWords key={copy.key} draft={copy} finish={choice => {
            const clear = () => {
              copy.forget();
              refresh(count => count + 1);
            };
            if (choice === "discard") clear();
            else run(() => create("notes", {
              title: "Words from this device", body: copy.words, pageType: "plain",
            }), clear);
          }} />)
        : <p>This page is no longer available. Your draft is still on this device.</p>)}
      {!beside && <Missing back="notes" />}
    </>
  );
}

export function MarkdownEditor({
  note: loaded,
  separate = false,
  period,
  date,
}: {
  note?: Note;
  separate?: boolean;
  period?: "daily" | "weekly";
  date?: string;
}) {
  const { update, create, run, go, remove, client, uid, mock, day, cal, reload } = useFlow();
  const drafts = useContext(Drafts);
  const { note, tasks, failed, missing } = usePageSnapshot(loaded, period === "daily");
  // Refresh the date's row when the open page disappears on another device.
  const refreshed = useRef(false);
  useEffect(() => {
    if (missing && period && !refreshed.current) {
      refreshed.current = true;
      reload?.();
    }
  }, [missing, period, reload]);
  const [scope] = useState(() => {
    if (!period) return "page:" + note?._id;
    const key = period + ":" + date;
    const existing = readPageDraft(drafts, key, mock ? "" : "tempo:page:" + uid + ":" + key, uid);
    // Never use the storage slot of an older page for its replacement.
    if (!note && (separate || existing?.pageId || readPageDraft(drafts, key + ":new",
      mock ? "" : "tempo:page:" + uid + ":" + key + ":new", uid)?.fresh)) return key + ":new";
    return note && (separate || !existing || (existing.pageId && existing.pageId !== note._id))
      ? key + ":" + note._id : key;
  });
  useEffect(() => {
    if (!mock) rememberOpenDraft(uid, scope);
  }, [mock, scope, uid]);
  const storageKey = mock ? "" : "tempo:page:" + uid + ":" + scope;
  const [initial] = useState(() => {
    const stored = readPageDraft(drafts, scope, storageKey, uid);
    const draft = stored?.pageId && stored.pageId !== note?._id ? undefined : stored;
    const base = { title: note?.title ?? date ?? "", body: note?.body ?? "" };
    const merged = draft && reconcile(draft.base, draft, base);
    return { base, draft, merged };
  });
  const [title, name] = useState(initial.merged?.title ?? initial.draft?.title ?? initial.base.title);
  const [raw, set] = useState(initial.merged?.body ?? initial.draft?.body ?? initial.base.body);
  // Give the editor and both save paths the same ids, even if the first
  // action on a legacy page is ticking the second copy.
  const body = useMemo(() => uniqueTaskIds(raw), [raw]);
  const [saved, markSaved] = useState(initial.base);
  const [preview, show] = useState(false);
  const [inline, write] = useState(initial.draft?.inline ?? "");
  const [conflict, resolveConflict] = useState<TextVersion | undefined>(
    initial.draft && !initial.merged ? initial.draft.base : undefined
  );
  const [storageFailed, warnStorage] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (conflict) heading.current?.focus(); }, [conflict]);
  const seen = useRef(note);
  useLayoutEffect(() => {
    if (!note || seen.current === note) return;
    seen.current = note;
    if (note.body === saved.body && note.title === saved.title) return;
    const base = conflict ?? saved;
    let merged = reconcile(base, { title, body }, note);
    // A linked task tick may arrive while editing unrelated prose.
    if (!merged && !conflict && title === note.title && base.title === title &&
        mergeTaskChanges(base.body, note.body, base.body) === note.body &&
        mergeTaskChanges(base.body, body, base.body) === base.body) {
      merged = { title, body: mergeTaskChanges(base.body, note.body, body) };
    }
    if (merged) {
      name(merged.title);
      set(merged.body);
    }
    resolveConflict(merged ? undefined : base);
    markSaved({ title: note.title, body: note.body });
  }, [note, saved, body, title, conflict]);
  const [tooLong, warn] = useState(false);
  const periodKey = !period && note?.date && (note.pageType === "daily" || note.pageType === "weekly")
    ? note.pageType + ":" + note.date : undefined;
  const lastWrite = useRef<string | null>(initial.draft ? JSON.stringify(initial.draft) : null);
  useLayoutEffect(() => {
    const draft = title !== saved.title || body !== saved.body || inline
      ? { title, body, inline, base: conflict ?? saved, pageId: note?._id, periodKey, fresh: !note?._id || undefined, session: drafts?.session } : undefined;
    if (draft) drafts?.pages.set(scope, draft);
    else drafts?.pages.delete(scope);
    drafts?.flush();
    if (!storageKey || !mayWrite(uid, drafts, storageKey, lastWrite.current)) return;
    try {
      if (draft) {
        const data = JSON.stringify(draft);
        if (!put("localStorage", storageKey, data)) return warnStorage(true);
        lastWrite.current = data;
      } else if (lastWrite.current && localStorage.getItem(storageKey) === lastWrite.current) {
        localStorage.removeItem(storageKey);
        lastWrite.current = null;
      }
      warnStorage(false);
    } catch { warnStorage(!!draft); }
  }, [drafts, scope, storageKey, uid, title, body, inline, saved, conflict, note?._id, periodKey]);
  const [kept, setKept] = useState(false);
  // Read the result after the editor's layout effect flushed this revision.
  useLayoutEffect(() => {
    setKept(drafts?.kept === true);
  });
  const plain = parseTempoBlocks(body).every(part => part.kind === "markdown");
  const [winner, found] = useState<Note>();
  const [refusedHelp, warnHelp] = useState<ReturnType<typeof findDanger>>(null);
  if (missing) return <MissingPage pageId={note?._id} scope={scope} />;
  const dayTasks = period === "daily" && date && tasks && <DayTasks date={date} tasks={tasks} />;
  if (conflict) {
    return (
      <section aria-labelledby="two-edits" style={{ overflowWrap: "anywhere" }}>
        {dayTasks}
        <h2 id="two-edits" ref={heading} tabIndex={-1}>Two versions of this page</h2>
        <p>Another device saved changes while you were writing. Both versions are here. Choose what to keep.</p>
        {storageFailed && <p role="alert">This device couldn’t store the draft. Copy it before leaving.</p>}
        {tooLong && <p role="alert">The combined page is too long. Copy the text before leaving.</p>}
        <article className="paper">
          <h3>Saved page</h3>
          <strong dir="auto">{saved.title}</strong>
          <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{saved.body}</p>
          <Button onClick={() => {
            name(saved.title);
            set(saved.body);
            resolveConflict(undefined);
          }}>Use the saved page</Button>
        </article>
        <article className="paper">
          <h3>Your draft</h3>
          <strong dir="auto">{title}</strong>
          <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{body}</p>
          <Button onClick={() => save(body)}>Keep my draft</Button>
        </article>
        <div className="line">
          <Button className="primary" onClick={() => save(uniqueTaskIds(
            saved.body + "\n\n---\n\n" + (saved.title === title ? "" : title + "\n\n") + body
          ), saved.title)}>Keep both</Button>
          <Button onClick={() => {
            set(mergeTaskChanges(conflict.body, saved.body, body));
            resolveConflict(undefined);
          }}>Continue editing my draft</Button>
        </div>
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
  function taskInput(next: string, nextTitle: string, base: TextVersion) {
    if (mock) return;
    if (!note) {
      if (period !== "weekly" || !date || !hasInlineTask(next)) return;
      return { date, title: nextTitle, body: next, before: "", ...cal.onlyDay(day) };
    }
    return {
      noteId: note._id, title: nextTitle, body: next, before: base.body, beforeTitle: base.title,
      ...cal.onlyDay(note.pageType === "daily" && note.date ? note.date : day),
    };
  }
  function save(next: string, nextTitle = title) {
    let target = { title: nextTitle, body: next };
    let needsChoice = false;
    warnHelp(null);
    run(async () => {
      // A page without a title is refused. The words of the page are read before that.
      if (!nextTitle.trim()) warnHelp(findDanger(next));
      let base = saved;
      for (let attempt = 0; ; attempt++) {
        const input = taskInput(target.body, target.title, base);
        const oversized = !!input && new TextEncoder().encode(
          JSON.stringify({ ...input, op: note ? "save_tasks" : "create_week" })
        ).length > 512 * 1024;
        warn(oversized);
        if (oversized) {
          warnHelp(findDanger(target.title + "\n" + target.body));
          return fail("validation");
        }
        try {
          return await persist(target.body, target.title, input);
        } catch (error) {
          if (!note || reason(error) !== "stale") throw error;
          const row = (await client.list(uid, "notes")).find(n => n._id === note._id);
          if (!row) throw error;
          const remote = { title: row.title, body: row.body };
          const merged = reconcile(base, target, remote);
          if (!merged || attempt > 0) {
            markSaved(remote);
            resolveConflict(conflict ?? saved);
            // The shell's declined-write result refreshes the snapshot without
            // showing a Saved receipt or disabling the comparison controls.
            needsChoice = true;
            return { proposal: { status: "rejected" } };
          }
          if (merged.title === remote.title && merged.body === remote.body) {
            target = remote;
            return;
          }
          target = merged;
          base = remote;
        }
      }
    }, () => {
      if (needsChoice) return;
      markSaved(target);
      name(current => current === title ? target.title : current);
      set(current => current === raw ? target.body : mergeTaskChanges(body, target.body, current));
      resolveConflict(undefined);
    });
  }
  async function persist(next: string, title: string, input: ReturnType<typeof taskInput>) {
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
      {storageFailed && <p role="alert">This device couldn’t store the draft. Copy it before leaving.</p>}
      {failed && <p role="alert">Couldn’t refresh this page. Reload to try again.</p>}
      {dayTasks}
      {tooLong && <p role="alert">This page is too long to save in one go. Your draft is still here. Copy some text to another page, then try saving again.</p>}
      <HelpFirst as="div" goal={title === saved.title ? "" : title} doneWhen={body === saved.body ? "" : body}>
      {refusedHelp && <Help line={refusedHelp.line} close={() => warnHelp(null)} />}
      <div className="editor-head">
        <Field
          label="Title"
          required
          value={title}
          onChange={(e) => name(e.target.value)}
        />
        <div className="line">
          <PageCover />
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
      {(title !== saved.title || body !== saved.body) && (
        <output data-page-draft="">
          {kept ? "Kept in this tab, not sent yet" : "Unsaved changes. Keep this tab open."}
        </output>
      )}
      <Prose blocks noteId={note?._id}
        body={body}
        change={preview ? undefined : set}
        tick={(id) => save(toggleBlock(body, id))}
      />
      </HelpFirst>
      {dictation && !preview && <PageSpeak key={scope} page={scope} add={(words) => set(body.replace(/\s*$/, "") + (body.trim() ? "\n\n" : "") + words + "\n")} />}
      {note && <PageLinks id={note._id} body={body} change={preview ? undefined : set} />}
      {note && !plain && (
        <p>Coach drafts are unavailable here because rewriting the page could remove Tempo blocks.</p>
      )}
      {note && plain && <PageCoach key={note._id} noteId={note._id}
        dirty={body !== saved.body || title !== saved.title || !!inline}
        onText={text => { set(text); markSaved({ title, body: text }); }} />}
      {!preview && (
        <HelpFirst as="div" goal={inline} limits={[500]}>
        <div className="line">
          <Field
            label="Inline task"
            value={inline}
            onChange={(e) => write(e.target.value)}
          />
          <Button
            disabled={!inline.trim() || inline.length > 500}
            onClick={() => {
              set(`${body}\n${tempoFence(newTaskBlock(inline.trim()))}\n`);
              write("");
            }}
          >
            Insert
          </Button>
        </div>
        </HelpFirst>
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
        <div key={task._id} className="row">
          <input type="checkbox" aria-label={task.title} checked={task.status === "done"}
            onMouseDown={event => {
              // Keep the text selection live while a pointer tick is saving.
              if (document.activeElement?.matches(".milkdown .ProseMirror")) event.preventDefault();
            }}
            onChange={() => run(() => tick(task))} />
          <To className="text" screen="tasks" id={task._id}><bdi>{task.title}</bdi></To>
          {task.dueAt != null && cal.dueDay(task) !== date && (
            <small>{dateWords({ dueAt: task.dueAt, dueOn: task.dueOn, today: day, cal, compact: "list" })}</small>
          )}
        </div>
      ))}
    </section>
  );
}

function UnopenedDayTasks({ date }: { date: string }) {
  const { tasks, failed } = usePageSnapshot(undefined, true);
  if (failed) return <p role="alert">Couldn’t load tasks for this day.</p>;
  return tasks ? <DayTasks date={date} tasks={tasks} /> : null;
}

function PeriodEditor({ period, date, note }: { period: "daily" | "weekly"; date: string; note?: Note }) {
  const { uid, mock, run } = useFlow();
  const drafts = useContext(Drafts);
  const key = period + ":" + date;
  const [startWeek, openWeek] = useState(false);
  const [copies] = useState(() => mock ? [] : pageDrafts(drafts, uid).filter(copy =>
    copy.scope === key || copy.scope.startsWith(key + ":") || copy.periodKey === key
  ));
  const oldIds = new Set(copies.flatMap(({ target }) => target.id && target.id !== note?._id ? [target.id] : []));
  // Older drafts without an id need the owner's date check before an editor can read them.
  const legacy = copies.find(copy => copy.target.period === key);
  const status = useDraftStatus(uid, legacy?.target);
  if (legacy && !status) return <output>Checking page…</output>;
  if (status === "failed" || (status && typeof status.ordinary !== "boolean")) return <p>Reconnect to check this page. Your draft is still on this device.</p>;
  const moved = status?.ordinary === false;
  return <>
    {moved && <PrivateNotice />}
    {[...oldIds].map(id => <MissingPage key={id} pageId={id} beside />)}
    {!mock && period === "daily" && !note
      ? <Button onClick={() => run(() => callFlow("pages","open_daily",{ date }))}>Open daily page</Button>
      : moved && !note && !startWeek
        ? <Button onClick={() => openWeek(true)}>Start a new week page</Button>
        : <MarkdownEditor note={note} date={date} period={period} separate={moved} />}
  </>;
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
      <PeriodEditor key={date + ":" + note?._id} note={note} date={date} period={period} />
    </>
  );
}
export function Pages() {
  const { screen, rows, id, create, day, go, run, update } = useFlow();
  const draw = useRemovalRows("notes");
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
    return note ? <><MarkdownEditor key={note._id} note={note} /><SendTask kind="page" id={note._id} /></> : <MissingPage />;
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
  const entries = draw(notes, (n, remove) => (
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
          {remove}
        </>
      )}
    </div>
  ), query);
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
          <HelpFirst as="div" className="contents" goal={reflection.description.value}>
            <Spoken><Area required name="body" label="Reflection" {...reflection.description} /></Spoken>
          </HelpFirst>
        </Form>
      ) : (
        <Links primary="newPage" to={["newPage", "daily", "weekly", "journal", "templates"]} />
      )}
      {!journal && <EditHistory />}
      {!journal && <RecentlyRemoved />}
      <Field
        type="search"
        label="Search pages"
        value={query}
        onChange={(e) => set(e.target.value)}
      />
      {entries.length ? entries : <Empty />}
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
