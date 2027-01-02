"use client";
// Universal chat (contract P05, P06): saved chats with history, a model menu, a Fast / Think / Super thinking switch, and a
// small label under each answer (model · intensity · "your key"). Layout follows the chat
// references in the universal chat spec; the look is Tempo's own classes.
// P07: "Add a file" uploads one .txt or .md file (images kept, not read yet) and shows a chip.
// P09: an answer shows chips for the sources it cites (files, links, past chats).
// P10: a play / stop button on every answer; "Read answers aloud" (Settings) reads new answers.
// P11: an answer's OpenUI card (checklist, card, table) shows under it, also after a reload.
import { useNewLook } from "../look/mark";
import { didNotCome } from "@/lib/ai/cut";
import { dictation } from "@/lib/ear/on";
import { WritingArea } from "@/components/coach-crisis/WritingField";
import { NoticeOwner, useVoiceCheck } from "../../lib/first-words-client";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { coachField } from "@/lib/ai/self-harm";
import { MEDICINE_LINES, medicineWords, route, talkOf } from "@/lib/ai/dose";
import { createContext, lazy, type ComponentProps, type ReactNode, Suspense, useCallback, useImperativeHandle, useLayoutEffect, type Ref, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ThreadDrafts } from "./JoinedTools";
import { PartAnswer } from "../parts/answers/Door";
import { MakeTask, useMessageLink } from "@/components/parts/agent-give/Door";
import { AnswerText, Help, HelpLines, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  type AnswerMeta,
  answerLabel,
  DEFAULT_MODEL_ID,
  INTENSITY_ORDER,
  type Intensity,
  isIntensity,
  type LabelWords,
  type ModelOption,
} from "@/lib/ai/models";
import type { Fact } from "@/lib/ai/coach-memory";
import { SEARCH_DEBOUNCE_MS } from "@/lib/coach-threads";
import {
  type ChatThreadSummary,
  parseSavedTurns,
  parseThreadSummaries,
  splitArchived,
} from "@/lib/conversationHistory";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { checkRefusal, openPerson, personHeader } from "@/lib/insforge/flow/operations";
import { type ChatArtifact, parseArtifact } from "@/lib/openui/chat-artifact";
import { MAX_UPLOAD_BYTES, type SourceStatus, type UploadErrorCode } from "@/lib/sources/extract";
import { answerWords, parseChips, type SourceChip } from "@/lib/sources/search";
import { LazyArtifact } from "./LazyArtifact";
import { CoachThread, type CoachTools, VoiceUnavailable } from "./CoachThread";
import { ChatHistory } from "./ChatHistory";
import { type Place, StopLink } from "@/components/flow/StopLink";
import { readStop } from "@/lib/ai/stops";
import {
  playAnswer,
  ReadAloudButton,
  stopSpeaking,
  useReadAloudPref,
  useSpeechLang,
  useStopReadingOnLeave,
} from "./ReadAloudButton";
import { SourceChips } from "./SourceChips";

const accounts = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
const modes = process.env.NEXT_PUBLIC_TEMPO_PART_MODES === "1";
const Usage = modes || accounts
  ? lazy(() => import("./JoinedTools").then(module => ({ default: module.Usage })))
  : null;

// ReplyHelp renders the fixed suffix. Keep the same words exactly once
// when the warning came from the question alone.
export function AnswerTools({ turn, children, ...props }: ComponentProps<NonNullable<typeof PartAnswer>>) {
  if (!PartAnswer) return null;
  if (turn.content === MEDICINE_LINES) return <AnswerText text={MEDICINE_LINES} />;
  const suffix = "\n" + MEDICINE_LINES;
  const appended = turn.content.endsWith(suffix);
  if (appended && props.blocked) return <><AnswerText text={turn.content} /><ReplyHelp text={turn.content} /></>;
  const body = appended ? turn.content.slice(0, -suffix.length) : turn.content;
  return (
    <PartAnswer {...props} turn={appended ? { ...turn, content: body } : turn}>
      {appended && medicineWords(body) === body && <AnswerText text={MEDICINE_LINES} />}
      {children}
    </PartAnswer>
  );
}

export function AnswerUsage({ turn }: { turn: Turn }) {
  return Usage && turn.role === "assistant" && turn.meta
    ? <Suspense fallback={null}><Usage meta={turn.meta} /></Suspense>
    : null;
}

type Review = (earlier: string[]) => Promise<boolean>;
type ReviewProps = {
  input: string;
  turns: Turn[];
  chatId: string | null;
  review: Ref<Review>;
};

const Sorter = process.env.NEXT_PUBLIC_TEMPO_PART_ROUTER === "1"
  ? lazy(async () => {
      const { useSorter } = await import("../parts/router/Sorter");
      function ReviewMessage({ input, turns, chatId, review }: ReviewProps) {
        const { check, panel } = useSorter(input, turns, chatId, false);
        useImperativeHandle(review, () => async earlier => {
          let approved = false;
          await check(earlier, () => { approved = true; });
          return approved;
        }, [check]);
        return panel;
      }
      return { default: ReviewMessage };
    })
  : null;

const DeviceDictation = process.env.NEXT_PUBLIC_TEMPO_DEVICE_VOICE === "1"
  ? lazy(() => import("../coach/voice/DeviceDictation").then(
      module => ({ default: module.DeviceDictation }),
      () => ({ default: VoiceUnavailable }),
    ))
  : null;

const WORD = { fast: "uc.fast", think: "uc.think", super: "uc.super" } as const;

const UPLOAD_ERROR: Record<
  UploadErrorCode,
  "uc.fileTooBig" | "uc.fileEmpty" | "uc.fileBadType" | "uc.fileNotSupported" | "uc.fileBadText"
> = {
  too_big: "uc.fileTooBig",
  empty: "uc.fileEmpty",
  bad_type: "uc.fileBadType",
  not_supported: "uc.fileNotSupported",
  bad_text: "uc.fileBadText",
};

export type Turn = {
  vote?: -1 | 0 | 1;
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: AnswerMeta;
  modelFailed?: boolean;
  cut?: boolean;
  /** P09: the sources this answer cites. */
  sources?: SourceChip[];
  calendarLine?: { date: string; text: string };
  /** P11: the answer's OpenUI card. */
  artifact?: ChatArtifact;
};

/** Local display and speech only. A stopped request can leave just the user turn. */
export function visibleTurns(turns: Turn[], pending = false): Turn[] {
  const visible = turns.map((turn, index) => {
    if (turn.role !== "assistant") return turn;
    const previous = turns[index - 1];
    const safe = medicineWords(turn.content, previous?.role === "user" ? previous.content : "");
    // Keep every citation and the original history, even when two hits carry the same label.
    const content = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && turn.sources?.length && !safe.includes(MEDICINE_LINES)
      ? safe.replace(/\bBased on (past chat|file|link|Tempo guide)( \[S\d{1,2}\])? and \1\b( \[S\d{1,2}\])?/g, "Based on $1$2$3")
      : safe;
    if (turn.calendarLine && content.endsWith(MEDICINE_LINES))
      return { ...turn, content, calendarLine: undefined };
    return content === turn.content ? turn : { ...turn, content };
  });
  const last = turns.at(-1);
  if (!pending && last?.role === "user") {
    const earlier = talkOf(turns.slice(-21, -1), turn => turn.content, turn => turn.role === "user").words;
    // A follow-up may refer to a dose only by "it". Include the local answer when available.
    const local = route(last.content, earlier).own ?? "";
    if (medicineWords(local, last.content) !== local) {
      visible.push({ id: last.id + "-medicine", role: "assistant", content: MEDICINE_LINES });
    }
  }
  return visible;
}

export function CalendarNote({ line }: { line?: Turn["calendarLine"] }) {
  return line ? (
    <p className="tp-xs tp-muted" data-component="CalendarLine" dir="auto">
      <a href={`/plan?date=${encodeURIComponent(line.date)}`}>{line.text}</a>
    </p>
  ) : null;
}

type Translate = ReturnType<typeof useLocale>["t"];

function labelWords(t: Translate): LabelWords {
  return {
    fast: t("uc.fast"),
    think: t("uc.think"),
    super: t("uc.super"),
    yourKey: t("uc.yourKey"),
    defaultModel: t("uc.defaultModel"),
  };
}

export type ModelPickerProps = {
  models: readonly ModelOption[];
  model: string;
  intensity: Intensity;
  disabled?: boolean;
  onModel: (id: string) => void;
  onIntensity: (value: Intensity) => void;
};

/** The model menu and the three-way intensity switch. Native controls, so Tab and arrow keys work. */
export function ModelPicker({
  models,
  model,
  intensity,
  disabled,
  onModel,
  onIntensity,
}: ModelPickerProps) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div
      className="tp-model-picker"
      data-component="ModelPicker"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "var(--tp-space-2, 8px)",
      }}
    >
      <label className="tp-small" htmlFor={`${id}-model`}>
        {t("uc.model")}
      </label>
      <select
        id={`${id}-model`}
        className="tp-input tp-small"
        value={model}
        disabled={disabled || models.length === 0}
        onChange={(event) => onModel(event.target.value)}
        style={{ maxWidth: "100%", minWidth: 0 }}
      >
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {(m.id === DEFAULT_MODEL_ID ? t("uc.defaultModel") : m.label) +
              (m.byok ? ` · ${t("uc.yourKey")}` : "")}
          </option>
        ))}
      </select>
      <fieldset
        className="tp-model-picker__intensity"
        disabled={disabled}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "var(--tp-space-2, 8px)",
          border: 0,
          margin: 0,
          padding: 0,
        }}
      >
        <legend
          className="tp-small"
          style={{ float: "inline-start", marginInlineEnd: "var(--tp-space-2, 8px)" }}
        >
          {t("uc.intensity")}
        </legend>
        {INTENSITY_ORDER.map((value) => (
          <label
            key={value}
            className="tp-small"
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <input
              type="radio"
              name={`${id}-intensity`}
              value={value}
              checked={value === intensity}
              onChange={() => onIntensity(value)}
            />
            <span>{t(WORD[value])}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/** The small line under an answer. */
export function AnswerLabel({ meta }: { meta: AnswerMeta }) {
  const { t } = useLocale();
  return (
    <p
      className="tp-xs tp-muted"
      data-component="AnswerLabel"
      data-intensity={meta.intensity}
      data-byok={meta.byok}
    >
      <span className="tp-sr-only">{t("uc.answeredBy")} </span>
      {answerLabel(meta, labelWords(t))}
    </p>
  );
}

export type UniversalChatViewProps = {
  /** The open conversation. Null before its first answer. */
  chatId?: string | null;
  models: readonly ModelOption[];
  model: string;
  intensity: Intensity;
  turns: readonly Turn[];
  input: string;
  busy: boolean;
  error: string | null;
  answerFailed?: boolean;
  notice?: string | null;
  onModel: (id: string) => void;
  onIntensity: (value: Intensity) => void;
  onInput: (text: string, reason: "edited" | "message") => void;
  onSend: (tempoOnce?: boolean) => void;
  /** The setting that stopped the last answer. */
  stopped?: Place;
  ownFailed?: boolean;
  /** P07: files added to this chat. */
  uploads?: readonly UploadChip[];
  uploading?: boolean;
  onUpload?: (file: File) => void;
  /** The page around it already has the title. */
  embedded?: boolean;
  /** Shown between the messages and the composer. */
  cards?: ReactNode;
  /** Shown instead of the composer's Send, for a message that must not go to an AI. */
  help?: ReactNode;
  review?: ReactNode;
  recovery?: ReactNode;
  onStop?: () => void;
  /** The person closed the advice. `help` is only the two numbers then. */
  folded?: boolean;
};

/** What one answer asks the person to decide. `proposals` is null when the cards could not be made. */
export type MadeCards = { id: string; proposals: Proposal[] | null; forget: Fact[] };
export type ChatCards = {
  /** The saved chat the person opened, or null for a new one. */
  opened: string | null;
  made: readonly MadeCards[];
  lastTurn?: Turn;
  lastMessage?: string;
  savedMessageAt: number;
  decided: (proposal: Proposal) => void;
};

export type UploadChip = { id: string; name: string; status: SourceStatus; chunks: number };

/** The chips for files added to this chat: name, then "ready" or "not read yet". */
export function UploadChips({ uploads }: { uploads: readonly UploadChip[] }) {
  const { t } = useLocale();
  if (uploads.length === 0) return null;
  return (
    <ul
      className="tp-upload-chips"
      data-component="UploadChips"
      aria-label={t("uc.files")}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "var(--tp-space-2, 8px)",
        listStyle: "none",
        margin: 0,
        padding: 0,
      }}
    >
      {uploads.map((file) => (
        <li
          key={file.id}
          className="tp-chip"
          data-status={file.status}
          style={{ maxWidth: "100%", minWidth: 0, whiteSpace: "normal" }}
        >
          <span dir="auto" style={{ overflowWrap: "anywhere" }}>
            {file.name}
          </span>
          <span className="tp-muted">
            {" "}
            · {file.status === "ready" ? t("uc.fileReady") : t("uc.fileNotRead")}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function UniversalChatView(props: UniversalChatViewProps) {
  const { t } = useLocale();
  const inputId = useId();
  const wasHelping = useRef(false);
  useEffect(() => {
    const asking = !!props.help && !props.folded;
    if (wasHelping.current && !asking) document.getElementById(inputId)?.focus();
    wasHelping.current = asking;
  }, [inputId, props.help, props.folded]);
  const { turns, busy, error, notice, input } = props;
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <section
      className="tp-universal-chat"
      data-component="UniversalChat"
      aria-labelledby={`${inputId}-title`}
    >
      {props.embedded ? (
        <h2 id={`${inputId}-title`} className="tp-sr-only">
          {t("uc.title")}
        </h2>
      ) : (
        <h1 id={`${inputId}-title`}>{t("uc.title")}</h1>
      )}
      <p className="tp-muted tp-small">{t("uc.sub")}</p>
      {notice ? <p className="tp-small tp-muted">{notice}</p> : null}
      <div className="tp-coach-thread" data-component="UniversalThread" aria-live="polite">
        {turns.length === 0 ? <p className="tp-muted">{t("uc.empty")}</p> : null}
        {turns.map((turn, index) => (
          <div key={turn.id} className="tp-msg" data-role={turn.role}>
            <p className="tp-xs tp-muted">{turn.role === "user" ? t("uc.you") : t("uc.tempo")}</p>
            {PartAnswer && turn.role === "assistant" ? (
                <Suspense fallback={<><AnswerText text={turn.content} sources={turn.sources}/><ReplyHelp text={turn.content}/>{turn.modelFailed && <HelpDoor failure />}{turn.meta && <AnswerLabel meta={turn.meta} />}</>}>
                  <AnswerTools turn={turn} blocked={!!props.help} draft={input}
                    question={!busy && turns[index-1]?.role === "user" ? turns[index-1].content : undefined}
                    retry={text => props.onInput(text, "message")}>
                    <CalendarNote line={turn.calendarLine} />
                    {turn.artifact && <LazyArtifact artifact={turn.artifact} />}
                    {turn.modelFailed && <HelpDoor failure />}{turn.meta && <AnswerLabel meta={turn.meta} />}
                  </AnswerTools>
                </Suspense>
              ) : <><p className="tp-msg__text" dir="auto" style={{ whiteSpace: "pre-wrap" }}>
              {turn.role === "assistant" ? <AnswerText text={turn.content} sources={turn.sources} /> : turn.content}
            </p>
            {turn.role === "assistant" && <ReplyHelp text={turn.content} />}
            {turn.role === "assistant" && <CalendarNote line={turn.calendarLine} />}
            {turn.modelFailed && <HelpDoor failure />}
            {turn.role === "assistant" && turn.artifact ? (
              <LazyArtifact artifact={turn.artifact} />
            ) : null}
            {turn.role === "assistant" && turn.sources?.length ? (
              <SourceChips sources={turn.sources} />
            ) : null}
            {turn.role === "assistant" && turn.meta ? <AnswerLabel meta={turn.meta} /> : null}
            {turn.role === "assistant" ? (
              <div
                data-component="AnswerActions"
                style={{ display: "flex", flexWrap: "wrap", gap: "var(--tp-space-2, 8px)" }}
              >
                <ReadAloudButton id={turn.id} text={answerWords(turn.content, turn.sources)} />
              </div>
            ) : null}</>}
            {!props.help && <AnswerUsage turn={turn} />}
            {!busy && turn.role === "assistant" && props.chatId && <MakeTask origin="coach" thread={props.chatId} id={turn.id} text={turn.content} folded={index < turns.length - 1} />}
          </div>
        ))}
        {busy ? (
          <output className="tp-msg tp-muted" aria-label={t("uc.working")}>
            {t("uc.working")}
          </output>
        ) : null}
      </div>
      {props.recovery}
      {props.cards}
      {props.help}
      {props.review}
      <form
        className="tp-composer"
        data-component="Composer"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSend();
        }}
      >
        <div className="tp-composer__box">
          <UploadChips uploads={props.uploads ?? []} />
          <label className="tp-sr-only" htmlFor={inputId}>
            {t("uc.message")}
          </label>
          <WritingArea
            autoComplete="off"
            id={inputId}
            className="tp-composer__input"
            dir="auto"
            rows={2}
            value={input}
            placeholder={t("uc.placeholder")}
            disabled={busy}
            onChange={(event) => props.onInput(event.target.value, "edited")}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                event.preventDefault();
                if (!Sorter || !event.repeat) props.onSend();
              }
            }}
          />
          <small>Enter sends. Shift + Enter starts a new line.</small>
          <div className="tp-composer__bar" style={{ flexWrap: "wrap" }}>
            {props.onUpload ? (
              <>
                <input
                  ref={fileRef}
                  id={`${inputId}-file`}
                  type="file"
                  hidden
                  accept=".txt,.md,.markdown,.png,.jpg,.jpeg,.gif,.webp,.pdf,.docx"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) props.onUpload?.(file);
                  }}
                />
                <button
                  type="button"
                  className="tp-btn tp-btn--secondary tp-btn--sm"
                  data-component="AddFile"
                  title={t("uc.fileHint")}
                  disabled={busy || props.uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  {props.uploading ? t("uc.uploading") : t("uc.addFile")}
                </button>
              </>
            ) : null}
            <ModelPicker
              models={props.models}
              model={props.model}
              intensity={props.intensity}
              disabled={busy}
              onModel={props.onModel}
              onIntensity={props.onIntensity}
            />
            {props.onStop ? (
              <button key="stop" type="button" className="tp-btn" onClick={event => {
                event.preventDefault();
                props.onStop?.();
              }}>Stop</button>
            ) : <button
              className="tp-btn tp-btn--primary tp-btn--sm"
              type="submit"
              style={{ marginInlineStart: "auto" }}
              disabled={busy || !input.trim() || (!!props.help && !props.folded)}
            >
              {t("uc.send")}
            </button>}
          </div>
        </div>
        {error && props.ownFailed && <button type="button" onClick={() => props.onSend(true)}>Use Tempo this time</button>}
        {error && <StopLink stop={props.stopped} />}
        {error && props.answerFailed && <HelpDoor failure />}
        {error ? (
          <p role="alert" className="tp-small" style={{ color: "var(--tp-danger)" }}>
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}

async function post(
  person: string | undefined,
  input: Record<string, unknown>,
  signal?: AbortSignal,
  answering?: () => void,
  progress?: (frame: { chatId?: string; preview?: string }) => void
): Promise<Record<string, unknown>> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-tempo-session": "1",
      ...personHeader(person),
      ...(progress ? { accept: "application/x-ndjson" } : {}),
    },
    body: JSON.stringify(input),
    signal,
  });
  if (res.ok) answering?.();
  if (progress && res.body && res.headers.get("content-type")?.includes("application/x-ndjson")) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw Error("Incomplete answer");
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const frame = JSON.parse(line);
        if (frame.result) return frame.result;
        progress(frame);
      }
    }
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  checkRefusal(res.status, person, data.help);
  // A refused message can come with help, for example from the entry when the session has ended. It is shown as an
  // answer, and the message stays in the box.
  if (!res.ok && input.op === "ask" && typeof data.help === "string")
    return { text: data.help, chatId: null, saved: false, meta: { model: DEFAULT_MODEL_ID, intensity: "fast", byok: false } };
  if (!res.ok && typeof data.error !== "string") throw new Error(String(res.status));
  return data;
}

let nextId = 0;
const newId = () => `t${Date.now().toString(36)}${(nextId++).toString(36)}`;

/** Saved turns from the server, with each answer's card and chips (P11), checked again here. */
export function toTurns(raw: unknown): Turn[] {
  const extras = new Map<string, Record<string, unknown>>();
  if (Array.isArray(raw)) {
    for (const row of raw) {
      if (!row || typeof row !== "object" || typeof row.id !== "string") continue;
      const before = PartAnswer && extras.get(row.id);
      if (before && row.role === "assistant") {
        // A replay can carry just the text. Keep the saved details by id.
        extras.set(row.id, {
          ...before, ...row,
          vote: row.vote ?? before.vote,
          sources: parseChips(row.sources).length ? row.sources : before.sources,
          receipt: row.receipt ?? before.receipt,
        });
      } else extras.set(row.id, row);
    }
  }
  const seen = new Set<string>();
  const saved = parseSavedTurns(raw);
  const unique = PartAnswer ? saved.filter(turn => {
    if (seen.has(turn.id)) return false;
    seen.add(turn.id);
    return true;
  }) : saved;
  return unique.map((turn) => {
    const extra = turn.role === "assistant" ? extras.get(turn.id) : undefined;
    const sources = parseChips(extra?.sources);
    const key = extra?.key as AnswerMeta["key"];
    const named = key && typeof key.label === "string" && typeof key.id === "string" && (key.version === undefined || typeof key.version === "number");
    return {
      id: turn.id,
      role: turn.role,
      content: turn.content,
      meta:
        turn.role === "assistant" && isIntensity(turn.intensity)
          ? { model: turn.model ?? DEFAULT_MODEL_ID, intensity: turn.intensity, byok: turn.byok, ...(named && { key }),
              ...(accounts && extra?.receipt ? { receipt: extra.receipt as AnswerMeta["receipt"] } : {}),
              ...(modes && typeof extra?.actualModel === "string" && { actualModel: extra.actualModel }),
              ...(modes && typeof extra?.costUsd === "number" && { costUsd: extra.costUsd }), ...(typeof extra?.provider === "string" && { provider: extra.provider }) }
          : undefined,
      ...(PartAnswer && (extra?.vote === 1 || extra?.vote === -1) ? { vote: extra.vote as 1 | -1 } : {}),
      ...(sources.length ? { sources } : {}),
      ...(extra && parseArtifact(extra.artifact)
        ? { artifact: parseArtifact(extra.artifact) ?? undefined }
        : {}),
    };
  });
}

// The workspace outlives Activity's effect cleanup when the panel is hidden.
export const CoachSession = createContext<{
  undo?: ReactNode;
  pending: (stop: (() => void) | null) => void;
  completed: (success: boolean) => boolean;
} | null>(null);

export type UniversalChatProps = {
  coach?: CoachTools;
  embedded?: boolean;
  /** Draws the cards. Without it the server makes none, because nobody could answer them. */
  cards?: (state: ChatCards) => ReactNode;
  /** Help to show for this text. While there is any, the text is not sent. */
  help?: (text: string, clear: () => void) => ReactNode;
};

const ChatScope = PartAnswer
  ? lazy(() => import("./JoinedTools").then(module => ({ default: module.ChatScope })))
  : null;

export function UniversalChat(props: UniversalChatProps = {}) {
  if (!ChatScope) return <Conversation {...props} />;
  return (
    <Suspense fallback={<output>Opening chat…</output>}>
      <ChatScope prefix={props.coach?.storageKey}>
        {drafts => <Conversation {...props} drafts={drafts} />}
      </ChatScope>
    </Suspense>
  );
}

function Conversation({ embedded, cards, help, coach, drafts }: UniversalChatProps & { drafts?: ThreadDrafts }) {
  const { t } = useLocale();
  // Everything this chat sends stays with the person it was opened for.
  const [person] = useState(openPerson);
  const fresh = useNewLook() && !!coach;
  const call = useMemo(() => post.bind(null, person), [person]);
  const [opened, setOpened] = useState<string | null>(null);
  const [made, setMade] = useState<MadeCards[]>([]);
  const wantsCards = !!cards;
  const [savedMessageAt, setSavedMessageAt] = useState(0);
  const [models, setModels] = useState<ModelOption[]>([
    { id: DEFAULT_MODEL_ID, label: "", byok: false },
  ]);
  const [model, setModel] = useState(DEFAULT_MODEL_ID);
  const [intensity, setIntensity] = useState<Intensity>("fast");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [local, setLocal] = useState(() => drafts?.read(null)?.body ?? "");
  const input = coach?.text ?? local;
  const setInput: CoachTools["write"] = coach?.write ?? ((text) => setLocal(text));
  const latestInput = useRef(input);
  useLayoutEffect(() => { latestInput.current = input; }, [input]);
  const practice = !!coach?.mock;
  const [announcement, announce] = useState("");
  const [failureCode, setFailureCode] = useState("");
  const [stopped, setStopped] = useState<Place>();
  const [limited, setLimited] = useState(false);
  const [phase, setPhase] = useState("");
  // A preview never becomes an assistant turn or model history.
  const previews = useRef(new Map<string | null, string>());
  const [partial, setPartial] = useState<string>();
  const session = useContext(CoachSession);
  const managed = !!session;
  const pendingTurn = useRef<{ id: string; text: string; chatId: string | null } | null>(drafts?.pending(null) ?? null);
  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      if (!managed) {
        request.current?.abort();
        request.current = null;
      }
    },
    [managed]
  );
  const [busy, setBusy] = useState(false);
  // Wait for twenty seconds without visible progress. Keep the snapshot until the next
  // request so later pauses in this answer never announce the same status twice.
  const [pause, setPause] = useState<{ phase: string; partial?: string }>();
  const waiting = !!coach && busy && !!phase;
  const waitPhase = fresh ? "" : phase;
  const waitPartial = fresh ? undefined : partial;
  useEffect(() => {
    if (!waiting || pause) return;
    const timer = setTimeout(() => setPause({ phase: waitPhase, partial: waitPartial }), 20_000);
    return () => clearTimeout(timer);
  }, [waiting, waitPhase, waitPartial, pause]);
  const slow = waiting && pause?.phase === waitPhase && pause.partial === waitPartial;
  const visible = useMemo(() => visibleTurns(turns, busy), [turns, busy]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // P06: saved chats.
  const [chatId, setChatId] = useState<string | null>(null);
  // A phrase can end differently ("I took the whole box to the car"). Keep the
  // caret in the composer during typing, then focus the phone on Send.
  const [typing, setTyping] = useState(false);
  const [dismissed, dismiss] = useState<string>();
  const earlier = talkOf(turns.slice(-20), turn => turn.content, turn => turn.role === "user").words;
  const gate = useHelpGate(coachField, true);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!drafts) return;
    if (first.current) {
      first.current = false;
      if (coach && drafts.wasInThread && input !== local) {
        setInput(local, "message");
        return;
      }
    }
    drafts.save(chatId, input, pendingTurn.current);
  }, [drafts, chatId, input, coach, local, setInput]);
  const restore = useCallback((id: string | null) => {
    if (!drafts || id === chatId) return;
    pendingTurn.current = drafts.pending(id);
    setPartial(previews.current.get(id));
    setInput(drafts.read(id)?.body ?? "", "message");
    setFailureCode("");
    gate.reset();
    setTyping(false);
    dismiss(undefined);
  }, [drafts, chatId, setInput, gate]);
  const [chats, setChats] = useState<ChatThreadSummary[]>([]);
  const [archived, setArchived] = useState<ChatThreadSummary[]>([]);
  const [query, setQuery] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const listRun = useRef(0);
  // P07: files added to this chat.
  const [uploads, setUploads] = useState<UploadChip[]>([]);
  const [uploading, setUploading] = useState(false);
  // P10: read aloud.
  const [readAloud] = useReadAloudPref();
  const checkVoice = useVoiceCheck();
  const confirmed = useContext(NoticeOwner);
  const previousOwner = useRef(confirmed);
  useEffect(() => {
    // Only a fresh server confirmation clears this refusal. Leave the draft in place.
    if (confirmed && !previousOwner.current && failureCode === "first_words") {
      setError(null);
      setFailureCode("");
      setPhase("");
    }
    previousOwner.current = confirmed;
  }, [confirmed, failureCode]);
  const speechLang = useSpeechLang();
  useStopReadingOnLeave();

  const upload = useCallback(
    async (file: File) => {
      setError(null);
      if (file.size > MAX_UPLOAD_BYTES) {
        setError(t("uc.fileTooBig"));
        return;
      }
      setUploading(true);
      try {
        const form = new FormData();
        form.append("file", file);
        if (chatId) form.append("chatId", chatId);
        const res = await fetch("/api/sources/upload", {
          method: "POST",
          headers: { "x-tempo-session": "1", ...personHeader(person) },
          body: form,
        });
        checkRefusal(res.status, person);
        const out = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        const source = out.source as Record<string, unknown> | undefined;
        if (res.ok && source && typeof source.id === "string") {
          const chip: UploadChip = {
            id: source.id,
            name: String(source.name ?? file.name),
            status: source.status === "ready" ? "ready" : "not_read",
            chunks: Number(source.chunks ?? 0),
          };
          setUploads((list) => [...list, chip]);
        } else {
          setError(t(UPLOAD_ERROR[out.code as UploadErrorCode] ?? "uc.fileError"));
        }
      } catch {
        setError(t("uc.fileError"));
      } finally {
        setUploading(false);
      }
    },
    [chatId, person, t]
  );

  useEffect(() => {
    if (practice) return;
    let live = true;
    call({ op: "models" })
      .then((out) => {
        if (!live) return;
        const list = Array.isArray(out.models) ? (out.models as ModelOption[]) : [];
        if (list.length) {
          setModels(list);
          setModel(list[0].id);
        }
      })
      .catch(() => {
        if (live) setNotice("Model choices didn’t load. The default is selected.");
      });
    return () => {
      live = false;
    };
  }, [practice, call]);

  const loadChats = useCallback(
    async (q: string) => {
      const run = ++listRun.current;
      setListLoading(true);
      // A search that failed shows no chats: the ones on the screen are not its results.
      const failed = () => {
        setListError(t("uc.historyError"));
        if (!q.trim()) return;
        setChats([]);
        setArchived([]);
      };
      try {
        const [main, old] = await Promise.all([
          call({ op: "threads", q }),
          call({ op: "threads", q, archived: true }),
        ]);
        if (run !== listRun.current) return;
        if (main.error || old.error || !Array.isArray(main.chats) || !Array.isArray(old.chats)) {
          failed();
          return;
        }
        const all = splitArchived([
          ...parseThreadSummaries(main.chats),
          ...parseThreadSummaries(old.chats),
        ]);
        setChats(all.live);
        setArchived(all.archived);
        setListError(null);
        setNow(Date.now());
      } catch {
        if (run === listRun.current) failed();
      } finally {
        if (run === listRun.current) setListLoading(false);
      }
    },
    [call, t]
  );

  useEffect(() => {
    if (practice) return;
    const timer = setTimeout(() => void loadChats(query), query ? SEARCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [loadChats, query, practice]);

  const show = coach?.show;
  const reset = useCallback(() => {
    setPhase("");
    announce("");
    setLimited(false);
    show?.("");
    setQuery("");
  }, [show]);
  const openChat = useCallback(
    async (id: string) => {
      if (busy) return;
      setError(null);
      setBusy(true);
      try {
        const out = await call({ op: "open", id });
        const chat = out.chat as Record<string, unknown> | null | undefined;
        if (chat && typeof chat === "object") {
          stopSpeaking();
          reset();
          restore(id);
          setChatId(id);
          const saved = toTurns(chat.turns);
          setLimited(saved.length === 200);
          setTurns(saved);
          setSavedMessageAt(parseSavedTurns(chat.turns).findLast(t => t.role === "user")?.createdAt ?? 0);
          setOpened(id);
          setMade([]);
          setUploads([]);
          setNotice(null);
        } else {
          setError(typeof out.error === "string" ? out.error : t("uc.chatGone"));
          void loadChats(query);
        }
      } catch {
        setError(t("uc.historyError"));
      } finally {
        setBusy(false);
      }
    },
    [busy, call, loadChats, query, t, reset, restore]
  );

  useMessageLink("coach", openChat);
  const setArchivedState = useCallback(
    async (id: string, op: "archive" | "unarchive") => {
      try {
        const out = await call({ op, id });
        if (out.ok !== true) setListError(t("uc.historyError"));
      } catch {
        setListError(t("uc.historyError"));
      }
      void loadChats(query);
    },
    [call, loadChats, query, t]
  );

  const newChat = useCallback(() => {
    if (busy) return;
    stopSpeaking();
    reset();
    restore(null);
    setChatId(null);
    setTurns([]);
    setOpened(null);
    setMade([]);
    setUploads([]);
    setError(null);
    setNotice(null);
  }, [busy, reset, restore]);

  const worried = gate.read(input, earlier);
  // Closed, the numbers stay above the message as long as its words do.
  const folded = !!worried && !worried.hint && dismissed === input;
  const helping = folded ? <HelpLines line={worried.line} /> : worried && dismissed !== input
    ? <Help line={worried.line} hint={worried.hint} typing={typing} close={() => { gate.close(worried); dismiss(input); }} clear={() => { gate.reset(); dismiss(undefined); setInput("", "reset"); }} />
    : help?.(input, () => setInput("", "reset"));
  function stopForHelp() {
    if (!worried) return false;
    setTyping(false);
    gate.reset(); dismiss(undefined);
    return true;
  }
  const review = useRef<Review | null>(null);
  const sorter = Sorter && !worried && !helping && !practice && !busy && !uploading ? (
    <Suspense fallback={<output>Checking what help to show…</output>}>
      <Sorter input={input} turns={turns} chatId={chatId} review={review} />
    </Suspense>
  ) : null;
  const send = async (voice?: AbortSignal, tempoOnce = false) => {
    const text = input.trim();
    if (stopForHelp() || !text || busy || helping || practice || uploading || request.current) return;
    if (Sorter && !await review.current?.(earlier)) return;
    if (Sorter && (voice?.aborted || request.current)) return;
    const controller = new AbortController();
    request.current = controller;
    session?.pending(stop);
    voice?.addEventListener("abort", stop, { once: true });
    if (!voice) show?.("");
    announce("");
    setFailureCode("");
    setStopped(undefined);
    setPause(undefined);
    setPhase("Waiting for Coach…");
    const previous = turns.at(-1);
    const retry = previous?.role === "user" && previous.content === text;
    if ((!retry && !drafts) || pendingTurn.current?.text !== text || pendingTurn.current.chatId !== chatId)
      pendingTurn.current = { id: crypto.randomUUID(), text, chatId };
    const pending = pendingTurn.current;
    drafts?.save(chatId, input, pending);
    const savedIn = (id: unknown) => {
      if (typeof id !== "string" || !id) return;
      if (drafts && pending.chatId === null) {
        drafts.moveNew();
        const preview = previews.current.get(null);
        if (preview !== undefined) previews.current.set(id, preview);
        previews.current.delete(null);
      }
      pending.chatId = id;
      setChatId(id);
    };
    const history = (retry ? turns.slice(0, -1) : turns)
      .slice(-20)
      .map(({ role, content }) => ({ role, content }));
    const questionId = retry ? previous.id : newId();
    if (!retry) setTurns((all) => [...all, { id: questionId, role: "user", content: text }]);
    if (drafts && !retry) {
      previews.current.delete(chatId);
      setPartial(undefined);
    }
    setError(null);
    setBusy(true);
    try {
      const out = await call(
        {
          op: "ask",
          turn: pending.id,
          ...(tempoOnce && { tempoOnce: true }),
          text,
          model: coach ? DEFAULT_MODEL_ID : model,
          ...(!coach && !tempoOnce && models.some(m => m.id === model && m.byok) && { ownOnly: true }),
          intensity,
          history,
          chatId,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(wantsCards ? { cards: true } : {}),
        },
        controller.signal,
        () => {
          if (request.current === controller) setPhase("Answering…");
        },
        frame => {
          if (request.current !== controller) return;
          savedIn(frame.chatId);
          if (frame.preview) {
            if (drafts) {
              previews.current.set(pending.chatId, frame.preview);
              setPartial(frame.preview);
            } else setPhase(frame.preview);
          }
        }
      );
      if (request.current !== controller) return;
      savedIn(out.chatId);
      if (typeof out.text === "string" && out.text.trim() && out.meta) {
        if (fresh && out.modelFailed && out.text === didNotCome(text)) {
          session?.completed(false);
          pendingTurn.current = null;
          setPhase("Answer failed.");
          setError("The answer didn’t arrive.");
          return;
        }
        setPhase("");
        if (out.saved !== false) {
          pendingTurn.current = null;
          gate.reset();
          previews.current.delete(pending.chatId);
          setPartial(undefined);
          if (!voice && (!drafts || latestInput.current === input)) setInput("", "sent");
        }
        const sources = parseChips(out.sources);
        const reply = answerWords(out.text, sources);
        const words = medicineWords(reply, text);
        announce(reply);
        const meta = out.meta as AnswerMeta;
        const answerId = PartAnswer && typeof out.answerId === "string" ? out.answerId : newId();
        const duplicate = PartAnswer && turns.some(turn => turn.id === answerId);
        if (duplicate) {
          if (!retry) setTurns(all => all.filter(turn => turn.id !== questionId));
          session?.completed(true);
          return words;
        }
        setTurns((all) => [
          ...all,
          {
            id: answerId,
            ...(PartAnswer && (out.vote === 1 || out.vote === -1) && { vote: out.vote as 1 | -1 }),
            role: "assistant",
            content: String(out.text),
            calendarLine: out.calendarLine as Turn["calendarLine"],
            modelFailed: out.modelFailed === true,
            cut: out.cut === true,
            meta,
            sources,
            artifact: parseArtifact(out.artifact) ?? undefined,
          },
        ]);
        if (wantsCards)
          setMade((all) => [
            ...all,
            {
              id: answerId,
              proposals: Array.isArray(out.proposals) ? (out.proposals as Proposal[]) : null,
              forget: Array.isArray(out.forget) ? (out.forget as Fact[]) : [],
            },
          ]);
        if ((!session || session.completed(true)) && !voice && readAloud)
          void playAnswer(answerId, words, speechLang, checkVoice);
        setNotice(out.saved === false ? t("uc.notSaved") : null);
        return words;
      } else {
        session?.completed(false);
        setPhase("Answer failed.");
        const reason = typeof out.error === "string" ? out.error : "";
        setStopped(readStop(out.stop));
        setFailureCode(out.retryable === false ? "setup" : typeof out.code === "string" ? out.code : "");
        // The server uses the same provider code for missing setup and temporary failures.
        const guidance = out.code === "provider" && reason === "No AI model is set up yet."
          ? "Live replies are off, but you can still draft an action from Add."
          : "";
        setError(
          fresh
            ? guidance || (reason && !/reach Tempo/i.test(reason) ? reason.split(/(?<=[.?])\s/)[0] : "The answer didn’t arrive.")
            : coach
            ? [reason, guidance, "Your message is still here."].filter(Boolean).join(" ")
            : reason || t("uc.sendError")
        );
      }
    } catch {
      if (request.current !== controller) return;
      session?.completed(false);
      setPhase("Answer failed.");
      setError(fresh ? "The answer didn’t arrive." : "Your message is still here.");
    } finally {
      voice?.removeEventListener("abort", stop);
      if (request.current === controller) {
        request.current = null;
        void loadChats(query);
        session?.pending(null);
        setBusy(false);
      }
    }
  };
  const stop = () => {
    request.current?.abort();
    request.current = null;
    session?.pending(null);
    setBusy(false);
    void loadChats(query);
    setPhase("Answer stopped.");
    setError("Your message is still here.");
  };
  function editDraft(value: string, reason: "edited" | "message") {
    setTyping(Math.abs(value.length - input.length) === 1);
    gate.reset();
    dismiss(undefined);
    coach?.write(value, reason);
    setError(null);
    if (!busy) setPhase("");
  }
  const lost = turns.at(-1);
  const recovery = drafts && !helping && lost?.role === "user" ? (
    <div style={{ overflowWrap: "anywhere" }}>
      {partial && <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{partial}</p>}
      {!busy && !(fresh && phase) && <output>Unfinished answer</output>}
      {!busy && !input && <button type="button" className="tp-btn" style={{ minHeight: 44 }}
        onClick={() => { if (coach) editDraft(lost.content, "message"); else setInput(lost.content, "message"); }}>
        Restore question
      </button>}
      {!busy && !coach && input.trim() === lost.content && phase && !failureCode &&
        <button type="button" className="tp-btn" style={{ minHeight: 44 }}
          onClick={() => void send()}>Try again</button>}
    </div>
  ) : null;
  // Tempo answers instead of a key, but not past a setting or a plan without any answers.
  const ownFailed = failureCode === "own_key" ||
    (!!stopped && stopped.place !== "controls" && stopped.setting !== "PLAN");
  const cardState: ChatCards = {
    opened, made, savedMessageAt, lastTurn: turns.at(-1),
    lastMessage: turns.findLast(t => t.role === "user")?.id,
    decided: proposal => setMade(all => all.map(batch => ({
      ...batch, proposals: batch.proposals?.map(p => p.id === proposal.id ? proposal : p) ?? null,
    }))),
  };
  const dictate = !dictation && coach?.panel === "add" && !practice && !busy && !uploading && !helping && !worried;
  if (coach)
    return (
      <CoachThread
        undo={session?.undo}
        chatId={chatId}
        coach={{
          ...coach,
          starters: waiting => (
            <>
              {!coach.panel && !chatId && !turns.length && !query && !listError && !listLoading && chats.length > 0 && (
                <button type="button" disabled={busy || uploading || !!uploads.length}
                  onClick={() => void openChat(chats[0].id)}>Continue last chat</button>
              )}
              {coach.starters(waiting)}
            </>
          ),
          tools: (...args) => <>
            {coach.tools(...args)}
            {dictate && DeviceDictation && (
              <Suspense fallback={null}>
                <DeviceDictation key={JSON.stringify([confirmed, chatId, turns.at(-1)?.id])}
                  draft={input} append={value => {
                    editDraft(value, "edited");
                    coach.show("");
                  }} />
              </Suspense>
            )}
          </>,
        }}
        recovery={slow && !drafts && phase !== "Waiting for Coach…" && phase !== "Answering…"
          ? <p dir="auto">{phase}</p> : recovery}
        review={sorter}
        askVoice={send}
        stopForHelp={stopForHelp}
        phase={slow && fresh ? (/[א-ת]/.test(input) ? "עדיין מכינים את התשובה שלך." : "Still working on it") : slow ? (/[א-ת]/.test(input) ? "עדיין מכינים את התשובה שלך." : "Still working on your answer.") : phase}
        announcement={announcement}
        limited={limited}
        failureCode={failureCode}
        stop={stop}
        onNew={newChat}
        history={
          <ChatHistory
            chats={chats}
            archived={archived}
            query={query}
            activeId={chatId}
            now={now}
            loading={listLoading}
            error={listError}
            onQuery={setQuery}
            onOpen={(id) => void openChat(id)}
            onArchive={(id) => void setArchivedState(id, "archive")}
            onUnarchive={(id) => void setArchivedState(id, "unarchive")}
            onNew={newChat}
            storageKey={coach.storageKey}
          />
        }
        models={models}
        model={model}
        intensity={intensity}
        turns={visible}
        input={busy && phase && coach.panel !== "voice" ? "" : input}
        busy={busy}
        error={error}
        notice={notice}
        onModel={setModel}
        onIntensity={setIntensity}
        onInput={editDraft}
        onSend={once => void send(undefined, once)}
        ownFailed={ownFailed}
        stopped={stopped}
        uploads={uploads}
        uploading={uploading}
        onUpload={(file) => void upload(file)}
        cards={!practice && cards?.(cardState)}
        inlineHelp={typing || folded ? helping : null}
        help={typing || folded ? null : helping}
        folded={folded}
      />
    );

  return (
    <div
      className="tp-universal-chat-layout"
      data-component="UniversalChatLayout"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-start",
        gap: "var(--tp-space-4, 16px)",
      }}
    >
      <div style={{ flex: "1 1 240px", maxWidth: "100%", minWidth: 0 }}>
        <ChatHistory
          chats={chats}
          archived={archived}
          query={query}
          activeId={chatId}
          now={now}
          loading={listLoading}
          error={listError}
          onQuery={setQuery}
          onOpen={(id) => void openChat(id)}
          onArchive={(id) => void setArchivedState(id, "archive")}
          onUnarchive={(id) => void setArchivedState(id, "unarchive")}
          onNew={newChat}
        />
      </div>
      <div style={{ flex: "3 1 340px", maxWidth: "100%", minWidth: 0 }}>
        <UniversalChatView
          chatId={chatId}
          models={models}
          model={model}
          intensity={intensity}
          turns={visible}
          input={input}
          busy={busy}
          error={error}
          answerFailed={phase === "Answer failed."}
          notice={notice}
          onModel={setModel}
          onIntensity={setIntensity}
          onInput={(text, reason) => {
            gate.reset(); dismiss(undefined);
            setInput(text, reason);
            if (error) setError(null);
          }}
          onSend={once => void send(undefined, once)}
        ownFailed={ownFailed}
        stopped={stopped}
          uploads={uploads}
          uploading={uploading}
          onUpload={(file) => void upload(file)}
          embedded={embedded}
          cards={cards?.(cardState)}
          recovery={recovery}
          onStop={drafts && busy && phase ? stop : undefined}
          review={sorter}
          help={helping}
          folded={folded}
        />
      </div>
    </div>
  );
}
