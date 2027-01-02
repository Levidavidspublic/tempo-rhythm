"use client";
// Room screens (contract P14): one room. Messages, the agents with their status, and the message box.
// While a message or a yes / no is out, the screen checks the room every 2 seconds so "Working" and replies show up.
// Cards waiting for a yes follow the conversation. The brief stays with the agent list.
import { Button, Empty, Loading } from "@/components/flow/ui";
import { RoomFace } from "./RoomFace";
import { messageWords } from "./change-words";
import { medicineWords, talkOf } from "@/lib/ai/dose";
import { AnswerText, ReplyHelp } from "@/components/coach-crisis/Help";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { type Brief, type BriefEdit, normalizeBrief } from "@/lib/rooms/brief";
import { type ApprovalRow, itemFromApproval, type NeedsYouItem } from "@/lib/rooms/needs-you";
import { didNotCome } from "@/lib/ai/cut";
import type { RoomAgent, RoomMessage } from "@/lib/server/ops/rooms-db";
import { AgentStrip } from "./AgentStrip";
import {
  ApprovalCard,
  RoomSummary,
  isSettled,
  type CardOutcome,
  type Decision,
  useDecisions,
} from "./ApprovalCard";
import { roomsApi } from "./api";
import { statusOf } from "./mention";
import { RoomBrief } from "./RoomBrief";
import { RoomComposer } from "./RoomComposer";

export const POLL_MS = 2000;

// Approval and receipt are separate system messages with the same change ID.
export function roomReceipts(messages: RoomMessage[], now: number, seen: Map<string, number>) {
  const open = new Map<string, RoomMessage>();
  for (const m of messages) {
    const id = (m.artifact as { changeId?: string } | null)?.changeId;
    if (m.sender_kind !== "system" || !id) continue;
    if (m.body.startsWith("Approved · ")) open.set(id, m);
    else open.delete(id); // Both confirmation and failure end the wait.
  }
  const late = new Set([...open.values()].filter((m) => now - (seen.get(m.id) ?? now) >= 60_000));
  const note = "\nNo confirmation yet. Check the app before trying again.";
  return {
    waiting: open.size > late.size,
    messages: late.size
      ? messages.map((m) => (late.has(m) ? { ...m, body: m.body + note } : m))
      : messages,
  };
}

export type RoomInfo = {
  id: string;
  title: string;
  purpose: string | null;
  archived_at?: string | null;
};

export type RoomViewBodyProps = {
  room: RoomInfo;
  agents: readonly RoomAgent[];
  messages: readonly RoomMessage[];
  stopping?: readonly string[];
  stopFailed?: readonly string[];
  busy?: boolean;
  error?: string | null;
  initialDraft?: string;
  retryRead?: () => void;
  onSaved?: () => void;
  onStop: (handle: string) => void;
  onSend: (text: string) => Promise<boolean> | boolean;
  /** Cards in this room that wait for a yes (P15). */
  approvals?: readonly NeedsYouItem[];
  busyOf?: (item: NeedsYouItem) => Decision | null;
  outcomeOf?: (item: NeedsYouItem) => CardOutcome | null;
  onDecide?: (item: NeedsYouItem, decision: Decision, edit?: BriefEdit, acknowledged?: boolean) => void;
  onKeep?: (id: string, keep: boolean) => void;
  /** The room is not there any more, but typed words for its brief still are. */
  gone?: boolean;
  /** The room brief (P16). Shown at the top when `onSaveBrief` is set. */
  brief?: Brief | null;
  onSaveBrief?: (edit: BriefEdit, version?: number) => Promise<boolean | "help" | Brief>;
};

function senderName(m: RoomMessage, agents: readonly RoomAgent[], you: string, tempo: string) {
  if (m.sender_kind === "human") return you;
  if (m.sender_kind === "system") return tempo;
  const a = agents.find((g) => g.handle === m.sender_handle);
  return a ? a.display_name : `@${m.sender_handle ?? "agent"}`;
}

export function RoomViewBody(props: RoomViewBodyProps) {
  const { t } = useLocale();
  const id = useId();
  const { room, agents, messages } = props;
  const first = props.approvals?.find((item) => !isSettled(props.outcomeOf?.(item)));
  const thread = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);
  // Carry the original question through each handoff, even for late replies.
  const questions = new Map<string, string>();
  const pending = new Map<string | null, Map<string, string>>();
  const unlinked = new Set<string>();
  const legacyHelp = new Set<string>();
  for (const m of messages) {
    if (m.sender_kind === "agent") pending.set(m.sender_handle, new Map());
  }
  for (const m of messages) {
    const parent = (m.artifact as { replyTo?: string | null } | null)?.replyTo;
    let question = m.sender_kind === "human" ? m.body : parent ? questions.get(parent) : undefined;
    const open = m.sender_kind === "agent" && pending.get(m.sender_handle);
    if (open) {
      if (parent) open.delete(parent);
      else if (parent === undefined && open.size === 1) {
        question = open.values().next().value;
        open.clear();
      } else if (parent === undefined && open.size > 1) {
        // For old rows with no metadata, keep safety text beside the original
        // symptom, never on a reply that could be about something else.
        for (const [id, body] of open) if (medicineWords("", body)) legacyHelp.add(id);
      }
    }
    if (parent === null || (open && question === undefined)) unlinked.add(m.id);
    if (question === undefined) continue;
    questions.set(m.id, question);
    if (m.mentions?.length) {
      for (const handle of m.mentions) pending.get(handle)?.set(m.id, question);
    } else if (m.sender_kind === "human") {
      for (const inbox of pending.values()) inbox.set(m.id, question);
    }
  }
  const questionFor = (m: RoomMessage) => questions.get(m.id);
  // Follow new replies on a phone until the reader scrolls up to the brief or Stop.
  const following = useRef(true);
  useEffect(() => {
    const sheet = thread.current?.closest(".content");
    if (!sheet) return;
    const track = () => {
      following.current = sheet.scrollHeight - sheet.scrollTop - sheet.clientHeight < 48;
    };
    sheet.addEventListener("scroll", track);
    return () => sheet.removeEventListener("scroll", track);
  }, []);
  // The anchor remounts on a new turn, not on each status poll.
  const followEnd = useCallback((anchor: HTMLDivElement | null) => {
    if (!anchor || !following.current || !window.matchMedia?.("(max-width: 760px)").matches) return;
    const sheet = anchor.closest(".content");
    if (sheet) sheet.scrollTop = sheet.scrollHeight;
  }, []);
  // The post can succeed even when a room agent times out or returns no words.
  const modelFailed =
    agents.some((a) => a.status === "failed" || a.status === "offline") ||
    (last?.sender_kind === "agent" && last.body === didNotCome(last.body));
  return (
    <div data-component="RoomView" data-room-id={room.id} className="room-layout">
      <header className="tp-pagehead" data-component="PageHeader">
        <div className="tp-pagehead__text">
          <Link className="tp-small" href="/rooms">
            {t("rooms.back")}
          </Link>
          <h1 className="tp-pagehead__title" dir="auto" style={{ overflowWrap: "anywhere" }}>
            {room.title}
          </h1>
          {props.retryRead && <div role="alert">Couldn’t refresh the room or its requests. <Button onClick={props.retryRead}>{t("rooms.retry")}</Button></div>}
          {room.purpose && !props.onSaveBrief ? (
            <p
              className="tp-pagehead__sub"
              dir="auto"
              style={{ margin: 0, overflowWrap: "anywhere" }}
            >
              {room.purpose}
            </p>
          ) : null}
        </div>
      </header>
      <aside className="room-about">
        {props.onSaveBrief ? (
          <details open className="room-brief group/fold">
            <RoomSummary>Shared brief</RoomSummary>
            <RoomBrief brief={props.brief ?? null} onSave={props.onSaveBrief} />
          </details>
        ) : null}
        <AgentStrip
          roomId={room.id}
          onSaved={room.archived_at ? undefined : props.onSaved}
          agents={agents}
          stopping={props.stopping}
          stopFailed={props.stopFailed}
          onStop={props.onStop}
        />
      </aside>
      <div ref={thread} className="room-thread">
        <section aria-labelledby={`${id}-msgs`} style={{ display: "grid", gap: 8, minWidth: 0 }}>
          <h2 id={`${id}-msgs`} className="sr-only">
            {t("rooms.messages")}
          </h2>
          {messages.length === 0 ? (
            <Empty>{t("rooms.noMessages")}</Empty>
          ) : (
            <ol
              role="log"
              data-component="RoomMessages"
              style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}
            >
              {messages.map((m) => (
                <li key={m.id} data-sender={m.sender_kind} className="room-message">
                  {m.sender_kind !== "system" && (
                    <RoomFace human={m.sender_kind === "human"} handle={m.sender_handle} />
                  )}
                  <div>
                    <strong>{senderName(m, agents, t("rooms.you"), t("rooms.tempo"))}</strong>
                    {m.sender_kind === "agent" && (
                      <span className="quiet text-sm" dir="ltr">
                        {m.sender_handle ? ` · @${m.sender_handle} · agent` : " · agent"}
                      </span>
                    )}
                    {unlinked.has(m.id) && <span className="quiet text-sm" dir="ltr"> · not linked to one question</span>}
                    <p
                      className="tp-small text-base"
                      dir="auto"
                      style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                    >
                      {m.sender_kind === "human" ? m.body : <AnswerText text={messageWords(m)} />}
                    </p>
                    {legacyHelp.has(m.id) && m.sender_kind === "human" && <AnswerText text={medicineWords("", m.body)} />}
                    {m.sender_kind !== "human" && <ReplyHelp text={medicineWords(m.body, questionFor(m))} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
        {props.approvals && props.approvals.length > 0 && props.onDecide ? (
          <section
            aria-labelledby={`${id}-needs`}
            data-component="RoomApprovals"
            style={{ display: "grid", gap: 8, minWidth: 0 }}
          >
            <h2 id={`${id}-needs`} className="sr-only">
              {t("needs.roomCards")}
            </h2>
            {props.approvals.map((item) => (
              <ApprovalCard
                key={item.id}
                item={item}
                primary={first === item}
                busy={props.busyOf?.(item) ?? null}
                outcome={props.outcomeOf?.(item) ?? null}
                onDecide={props.onDecide as NonNullable<typeof props.onDecide>}
                onKeep={props.onKeep}
              />
            ))}
          </section>
        ) : null}
        {props.gone ? (
          <p className="tp-small" role="alert">
            {t("rooms.notFound")}
          </p>
        ) : room.archived_at ? (
          <p className="tp-small tp-muted">{t("rooms.archived")}</p>
        ) : (
          <RoomComposer
            quiet={!!first}
            earlier={
              talkOf(
                messages,
                (m) => m.body,
                (m) => m.sender_kind === "human"
              ).words
            }
            agents={agents}
            busy={props.busy}
            error={props.error}
            modelFailed={modelFailed}
            initialValue={props.initialDraft}
            onSend={(text) => {
              following.current = true;
              return props.onSend(text);
            }}
          />
        )}
        <div key={`${last?.id}-${first?.id}-${props.busy}`} ref={followEnd} />
      </div>
    </div>
  );
}

type Loaded = {
  room: RoomInfo;
  agents: RoomAgent[];
  messages: RoomMessage[];
  approvals: NeedsYouItem[];
  brief: Brief | null;
};

/** One stay in one room. It lasts while something covers the screen, and ends when the room ID changes. */
type Visit = { id: string };
/** One Stop: for one agent in the open room, and for the turns it was working on at the tap. */
type Stop = { visit: Visit; handle: string; agent: string; turns: readonly string[]; failed: boolean };
/** The server names the turns an agent is working on. Without names, one stretch of "Working" is one turn. */
const turnsOf = (agent?: RoomAgent) => Object.keys(agent?.turns ?? {});
/** Stop means the turns on the screen. One that began since is not stopped. */
export const stopRequest = (room: string, handle: string, turns: readonly string[]) =>
  ({ op: "stop", room, handle, ...(turns.length && { turns }) });
function stillFor(stop: Stop, agents: readonly RoomAgent[]) {
  const agent = agents.find((a) => a.handle === stop.handle && a.id === stop.agent);
  if (!agent || statusOf(agent.status) !== "working") return false;
  const turns = turnsOf(agent);
  return !turns.length || !stop.turns.length || turns.some((turn) => stop.turns.includes(turn));
}

export function RoomScreen({ id }: { id: string }) {
  const { t } = useLocale();
  const [seen, setSeen] = useState(() => new Map<string, number>());
  const [visit, setVisit] = useState<Visit>({ id });
  if (visit.id !== id) setVisit({ id });
  const [data, setData] = useState<Loaded | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  // The address can change without a new screen, so a send belongs to its room.
  const [sending, setSending] = useState<readonly string[]>([]);
  const busy = sending.includes(id);
  const [sendError, setError] = useState<{ visit: Visit; text: string } | null>(null);
  const error = sendError?.visit === visit ? sendError.text : null;
  const [readFailed, setReadFailed] = useState(false);
  const [stops, showStops] = useState<readonly Stop[]>([]);
  // What is shown, at once. An answer for a Stop that is no longer in here changes nothing.
  const live = useRef(stops);
  const keepStops = useCallback((next: readonly Stop[]) => {
    live.current = next;
    showStops(next);
  }, []);
  /** The open visit. An answer for another one comes too late. */
  const open = useRef(visit);
  /** Covered or closed: no reads until the screen is back. Outcomes that come meanwhile are kept. */
  const resting = useRef(true);
  const generation = useRef(0);
  const loading = useRef(false);

  const load = useCallback(async () => {
    // Late work of an earlier room must not push out the read of this one.
    const late = () => resting.current || open.current !== visit;
    if (late()) return;
    const request = ++generation.current;
    loading.current = true;
    try {
      const [out, aps] = await Promise.all([
        roomsApi({ op: "get", room: id }),
        roomsApi({ op: "approvals", room: id }).catch(() => null),
      ]);
      if (late() || generation.current !== request) return;
      setReadFailed(!aps);
      if (!out.room) {
        setState("missing");
        setData((old) => old && { ...old, approvals: [] });
        return;
      }
      const room = out.room as RoomInfo;
      const messages = Array.isArray(out.messages) ? (out.messages as RoomMessage[]) : [];
      const at = performance.now();
      setSeen((prev) => new Map(messages.map((m) => [m.id, prev.get(m.id) ?? at])));
      const agents = Array.isArray(out.agents) ? (out.agents as RoomAgent[]) : [];
      // A Stop ends with its turn, so the next turn starts with a free button and without the old warning.
      keepStops(live.current.filter((stop) => stillFor(stop, agents)));
      setData(old => ({
        room,
        agents,
        messages,
        brief: normalizeBrief(out.brief),
        approvals: !aps && old?.room.id === room.id ? old.approvals :
          (Array.isArray(aps?.approvals) ? (aps.approvals as ApprovalRow[]) : []).map((a) =>
            itemFromApproval(a, room.title)
          ),
      }));
      setState("ready");
    } catch {
      if (!late() && generation.current === request) {
        setReadFailed(true);
        // Keep mounted editors on a failed refresh.
        setState((s) => (s === "loading" ? "error" : s));
      }
    } finally {
      if (generation.current === request) loading.current = false;
    }
  }, [id, visit, keepStops]);

  useEffect(() => {
    // A cover also ends this effect and starts it again. Only another visit ends the Stops.
    open.current = visit;
    resting.current = false;
    keepStops(live.current.filter((stop) => stop.visit === visit));
    const refresh = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", refresh);
    void load();
    return () => {
      resting.current = true;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [visit, load, keepStops]);

  const { decide, anyBusy, busyOf, outcomeOf } = useDecisions(() => void load());
  // A brief card stays after it left the list: while it holds typed words, and to say why an answer was refused.
  const [words, setWords] = useState<readonly string[]>([]);
  const [asked, setAsked] = useState<readonly string[]>([]);
  const known = useRef(new Map<string, NeedsYouItem>());
  for (const item of data?.approvals ?? []) known.current.set(item.id, item);
  const onKeep = useCallback((card: string, keep: boolean) => {
    const without = (ids: readonly string[]) => ids.filter((other) => other !== card);
    setWords((ids) => (keep ? [...without(ids), card] : without(ids)));
    if (!keep) setAsked(without);
  }, []);
  const [now, setNow] = useState(0);
  const { waiting, messages } = roomReceipts(data?.messages ?? [], now, seen);
  const working = data?.agents.some((a) => statusOf(a.status) === "working") ?? false;
  useEffect(() => {
    if (!busy && !working && !anyBusy && !waiting) return;
    const timer = setInterval(() => {
      if (waiting) setNow(performance.now());
      if (!loading.current) void load();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [busy, working, anyBusy, waiting, load]);

  const pendingSend = useRef<{
    room: string;
    body: string;
    requestId: string;
    edited: boolean;
  } | null>(null);
  // Seeing the message clears the warning. A retry still needs the same ID.
  useEffect(() => {
    const draft = pendingSend.current;
    if (!draft) return;
    if (draft.room !== id) {
      pendingSend.current = null;
      setError(null);
    } else if (
      error &&
      data?.messages.some((m) => "request_id" in m && m.request_id === draft.requestId)
    ) {
      setError(null);
    }
  }, [data, error, id]);

  const send = async (text: string) => {
    setSending((rooms) => [...rooms, id]);
    setError(null);
    try {
      const field = document.querySelector<HTMLTextAreaElement>(
        `[data-room-id="${CSS.escape(id)}"] [data-component="RoomComposer"] textarea`
      );
      if (pendingSend.current?.room !== id || pendingSend.current.body !== text) {
        const draft = { room: id, body: text, requestId: crypto.randomUUID(), edited: false };
        pendingSend.current = draft;
        // The first edit ends this retry, even if the same words come back.
        field?.addEventListener(
          "input",
          () => {
            draft.edited = true;
            if (pendingSend.current === draft) pendingSend.current = null;
          },
          { once: true }
        );
      }
      const sending = pendingSend.current;
      const pending = roomsApi({ op: "post", room: id, body: text, requestId: sending.requestId });
      setTimeout(() => void load(), 300);
      const out = await pending;
      if (out.ok !== true) throw new Error(String(out.error ?? "not_sent"));
      if (pendingSend.current === sending) pendingSend.current = null;
      if (out.suggestionError && open.current === visit) setError({ visit, text: t("brief.suggestionError") });
      return !sending.edited && field?.value.trim() === text;
    } catch {
      if (open.current === visit) setError({ visit, text: t("rooms.sendError") });
      return false;
    } finally {
      setSending((rooms) => rooms.filter((room) => room !== id));
      void load();
    }
  };

  const saveBrief = async (edit: BriefEdit, version?: number) => {
    try {
      const out = await roomsApi({ op: "brief_save", room: id, version, ...edit });
      if (out.error === "stale") {
        const latest = await roomsApi({ op: "brief_get", room: id });
        return normalizeBrief(latest.brief) ?? false;
      }
      return out.error === "help" ? "help" : out.ok === true;
    } catch {
      return false;
    } finally {
      void load();
    }
  };

  const stop = async (handle: string) => {
    const agent = data?.agents.find((a) => a.handle === handle);
    if (!agent) return;
    const own: Stop = { visit, handle, agent: agent.id, turns: turnsOf(agent), failed: false };
    const others = live.current.filter((other) => other.handle !== handle);
    keepStops([...others, own]);
    const failed = await roomsApi(stopRequest(id, handle, own.turns)).then(() => false, () => true);
    // The room was left or that turn has ended: this answer is about nothing on the screen.
    if (!live.current.includes(own)) return;
    // A later check of the room can work and still show "Working", so the failure is said by itself.
    keepStops(live.current.flatMap((one) => one !== own ? one : failed ? { ...own, failed } : []));
    void load();
  };

  const shownStops = stops.filter((stop) => stop.visit === visit);
  if (state === "loading" || (state === "ready" && data?.room.id !== id))
    return (
      <Loading>
        <output>{t("rooms.loading")}</output>
      </Loading>
    );
  const answered = (card: string) => {
    const item = known.current.get(card);
    return !item || ["approved", "declined"].includes(outcomeOf(item) ?? "");
  };
  const waitingWords = [...new Set([...words, ...asked.filter((card) => !answered(card))])]
    .filter((card) => !data?.approvals.some((a) => a.id === card))
    .flatMap((card) => known.current.get(card) ?? [])
    // The address can change without a new screen. A card belongs to its own room.
    .filter((item) => item.where.href === `/rooms/${id}`);
  // Typed words, and why they were not saved, stay in sight when the room is deleted meanwhile.
  const gone = state === "missing" && data?.room.id === id && waitingWords.length > 0;
  if ((state === "missing" && !gone) || state === "error" || !data)
    return (
      <div style={{ display: "grid", gap: 8, justifyItems: "start" }}>
        <p className="tp-small" role="alert">
          {state === "missing" ? t("rooms.notFound") : t("rooms.roomLoadError")}
        </p>
        <Link className="text-primary underline" href="/rooms">
          {t("rooms.back")}
        </Link>
      </div>
    );
  return (
    <RoomViewBody
      key={id}
      retryRead={readFailed ? () => void load() : undefined}
      onSaved={() => void load()}
      room={data.room}
      agents={data.agents}
      messages={messages}
      stopping={shownStops.filter((s) => !s.failed).map((s) => s.handle)}
      stopFailed={shownStops.filter((s) => s.failed).map((s) => s.handle)}
      busy={busy}
      error={error}
      onStop={(h) => void stop(h)}
      onSend={send}
      gone={gone}
      approvals={[...data.approvals, ...waitingWords]}
      busyOf={busyOf}
      outcomeOf={outcomeOf}
      onDecide={(item, decision, edit, acknowledged) => {
        if (item.brief) setAsked((ids) => [...ids, item.id]);
        void decide(item, decision, edit, acknowledged);
      }}
      onKeep={onKeep}
      brief={data.brief}
      onSaveBrief={saveBrief}
    />
  );
}
