"use client";
// Room screens (contract P14): the message box. Typing @ opens the list of agents in the room;
// Up / Down move, Enter or Tab adds `@handle `, Escape closes it. Enter sends, Shift+Enter is a new line.
// Layout follows the mention references in the universal chat spec; the look is Tempo's own classes.
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { type KeyboardEvent, type ReactNode, type Ref, useEffect, useId, useRef, useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  activeMention,
  composerKey,
  insertMention,
  type MentionAgent,
  matchAgents,
} from "./mention";

export type RoomComposerViewProps = {
  value: string;
  help?: ReactNode;
  /** Null when the @ list is closed. */
  options: readonly MentionAgent[] | null;
  active: number;
  busy?: boolean;
  error?: string | null;
  modelFailed?: boolean;
  textareaRef?: Ref<HTMLTextAreaElement>;
  onChange: (value: string, caret: number) => void;
  onCaret: (caret: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onPick: (index: number) => void;
  onSend: () => void;
};

export function RoomComposerView(props: RoomComposerViewProps) {
  const { t } = useLocale();
  const id = useId();
  const { value, options, active, busy, error } = props;
  const open = options !== null;
  const listId = `${id}-mentions`;
  const optionId = (i: number) => `${id}-opt-${i}`;
  return (
    <form
      data-component="RoomComposer"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSend();
      }}
      style={{ display: "grid", gap: "var(--tp-space-2, 8px)", minWidth: 0, position: "relative" }}
    >
      {props.help}
      <label className="tp-sr-only" htmlFor={`${id}-input`}>
        {t("rooms.message")}
      </label>
      {open ? (
        <div
          className="tp-card"
          style={{ padding: "var(--tp-space-1, 4px)", minWidth: 0 }}
          data-component="MentionList"
        >
          <p id={`${id}-hint`} className="tp-xs tp-muted" style={{ margin: "4px 8px" }}>
            {options.length > 0
              ? t("rooms.mentionHint").replace("{n}", String(options.length))
              : t("rooms.mentionNone")}
          </p>
          <div
            id={listId}
            role="listbox"
            aria-label={t("rooms.mentionList")}
            style={{ display: "grid", gap: 2 }}
          >
            {options.map((a, i) => (
              <div
                key={a.handle}
                id={optionId(i)}
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                data-handle={a.handle}
                onMouseDown={(event) => {
                  event.preventDefault();
                  props.onPick(i);
                }}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "baseline",
                  gap: "var(--tp-space-2, 8px)",
                  padding: "var(--tp-space-2, 8px)",
                  borderRadius: "var(--tp-radius-md, 8px)",
                  cursor: "pointer",
                  background: i === active ? "var(--tp-hover)" : undefined,
                  fontWeight: i === active ? 600 : undefined,
                  minWidth: 0,
                }}
              >
                <span dir="ltr">@{a.handle}</span>
                <span className="tp-xs tp-muted" style={{ overflowWrap: "anywhere" }}>
                  {a.display_name}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <div className="room-input" style={{ display: "grid", gap: "var(--tp-space-2, 8px)" }}>
        <textarea
          id={`${id}-input`}
          ref={props.textareaRef}
          className="tp-textarea"
          dir="auto"
          rows={2}
          value={value}
          placeholder={t("rooms.placeholder")}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-describedby={open ? `${id}-hint` : undefined}
          aria-activedescendant={open && options.length > 0 ? optionId(active) : undefined}
          onChange={(event) =>
            props.onChange(
              event.target.value,
              event.target.selectionStart ?? event.target.value.length
            )
          }
          onSelect={(event) => props.onCaret(event.currentTarget.selectionStart ?? 0)}
          onKeyDown={props.onKeyDown}
          style={{ flex: "1 1 auto", minWidth: 0, minHeight: "calc(var(--tp-space-10, 40px) * 2)" }}
        />
        <div className="room-actions">
          <span>Use @ to choose who answers.</span>
          <button
            type="submit"
            className="tp-btn tp-btn--primary primary"
            disabled={busy || !value.trim()}
            style={{ flex: "0 0 auto" }}
          >
            {busy ? t("rooms.sending") : t("rooms.send")}
          </button>
        </div>
      </div>
      {(error || props.modelFailed) && <HelpDoor failure reveal />}
      {error ? (
        <p className="tp-error-text" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </form>
  );
}

export type RoomComposerProps = {
  earlier?: readonly string[];
  agents: readonly MentionAgent[];
  busy?: boolean;
  error?: string | null;
  modelFailed?: boolean;
  /** Starting text (tests and drafts). The caret starts at its end. */
  initialValue?: string;
  /** Sends the text. Resolve true to clear the box. */
  onSend: (text: string) => Promise<boolean> | boolean;
};

export function RoomComposer({
  earlier,
  agents,
  busy,
  error,
  modelFailed,
  initialValue = "",
  onSend,
}: RoomComposerProps) {
  const gate = useHelpGate();
  const [help, setHelp] = useState(false);
  const [value, setValue] = useState(initialValue);
  const [caret, setCaret] = useState(initialValue.length);
  const [active, setActive] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [moveCaret, setMoveCaret] = useState<number | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  const mention = activeMention(value, caret);
  const open = mention !== null && mention.start !== dismissedAt;
  const options = open && mention ? matchAgents(agents, mention.query) : null;
  const safeActive = options && options.length > 0 ? Math.min(active, options.length - 1) : 0;

  useEffect(() => {
    if (moveCaret === null || !ref.current) return;
    ref.current.focus();
    ref.current.setSelectionRange(moveCaret, moveCaret);
    setMoveCaret(null);
  }, [moveCaret]);

  const pick = (index: number) => {
    const agent = options?.[index];
    if (!agent || !mention) return;
    const next = insertMention(value, mention, caret, agent.handle);
    gate.reset();
    setValue(next.text);
    setCaret(next.caret);
    setActive(0);
    setMoveCaret(next.caret);
  };

  const warning = gate.read(value, earlier);
  const send = async () => {
    const text = value.trim();
    if (!text || busy) return;
    if (warning) return setHelp(true);
    if (await onSend(text)) {
      gate.reset();
      setValue("");
      setCaret(0);
      setDismissedAt(null);
    }
  };

  return (
    <RoomComposerView
      help={help && warning && <Help hint={warning.hint} close={() => { gate.close(warning); setHelp(false); ref.current?.focus(); }} />}
      value={value}
      options={options}
      active={safeActive}
      busy={busy}
      error={error}
      modelFailed={modelFailed}
      textareaRef={ref}
      onChange={(v, c) => {
        gate.reset();
        setHelp(false);
        setValue(v);
        setCaret(c);
        setActive(0);
      }}
      onCaret={setCaret}
      onPick={pick}
      onSend={send}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        const act = composerKey(event.key, {
          open: options !== null,
          count: options?.length ?? 0,
          active: safeActive,
          shift: event.shiftKey,
        });
        if (act.action === "none") return;
        event.preventDefault();
        if (act.action === "move") setActive(act.active);
        else if (act.action === "pick") pick(act.index);
        else if (act.action === "close" && mention) setDismissedAt(mention.start);
        else if (act.action === "send") void send();
      }}
    />
  );
}
