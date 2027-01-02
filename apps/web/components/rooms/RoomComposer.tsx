"use client";
// Room screens (contract P14): the message box. Typing @ opens the list of agents in the room;
// Up / Down move, Enter or Tab adds `@handle `, Escape closes it. Enter sends, Shift+Enter is a new line.
// Layout follows the mention references in the universal chat spec; the look is Tempo's own classes.
import { Check } from "lucide-react";
import { Button } from "@/components/flow/ui";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RoomFace } from "./RoomFace";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import {
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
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
  quiet?: boolean;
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
  useEffect(() => {
    if (open)
      document.getElementById(`${id}-opt-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, id]);
  return (
    <form
      className="message-box"
      data-component="RoomComposer"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSend();
      }}
      style={{ display: "grid", gap: "var(--tp-space-2, 8px)", minWidth: 0, position: "relative" }}
    >
      {props.help}
      <Label className="sr-only" htmlFor={`${id}-input`}>
        {t("rooms.message")}
      </Label>
      {open ? (
        <div
          className="room-mentions"
          style={{ padding: "var(--tp-space-1, 4px)", minWidth: 0 }}
          data-component="MentionList"
        >
          <p id={`${id}-hint`} className="quiet text-sm" style={{ margin: "4px 8px" }}>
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
              <Button
                type="button"
                className="text"
                key={a.handle}
                id={optionId(i)}
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                data-handle={a.handle}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => props.onPick(i)}
              >
                {i === active && <Check aria-hidden="true" />}
                <RoomFace handle={a.handle} />
                <span dir="ltr">@{a.handle}</span>
                <span className="quiet text-sm" style={{ overflowWrap: "anywhere" }}>
                  {a.display_name}
                </span>
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      <Textarea
        id={`${id}-input`}
        ref={props.textareaRef}
        dir="auto"
        rows={2}
        value={value}
        placeholder={t("rooms.placeholder")}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-describedby={error ? `${id}-error` : open ? `${id}-hint` : undefined}
        aria-activedescendant={open && options.length > 0 ? optionId(active) : undefined}
        onChange={(event) =>
          props.onChange(
            event.target.value,
            event.target.selectionStart ?? event.target.value.length
          )
        }
        onSelect={(event) => props.onCaret(event.currentTarget.selectionStart ?? 0)}
        onKeyDown={props.onKeyDown}
      />
      <div className="room-actions quiet text-sm">
        <span className="grow">Use @ to choose who answers.</span>
        <Button
          type="submit"
          className={props.quiet ? undefined : "primary"}
          disabledReason={busy ? "Sending…" : "Write something first."}
          disabled={busy || !value.trim()}
          style={{ flex: "0 0 auto" }}
        >
          {busy ? t("rooms.sending") : t("rooms.send")}
        </Button>
      </div>
      {(error || props.modelFailed) && <HelpDoor failure reveal />}
      {error ? (
        <p id={`${id}-error`} className="tp-error-text" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </form>
  );
}

export type RoomComposerProps = {
  earlier?: readonly string[];
  agents: readonly MentionAgent[];
  quiet?: boolean;
  busy?: boolean;
  error?: string | null;
  modelFailed?: boolean;
  /** Starting text (tests and drafts). The caret starts at its end. */
  initialValue?: string;
  /** Sends the text. Resolve true to clear the box. */
  onSend: (text: string) => Promise<boolean> | boolean;
  /** What would be sent changed, by typing or by a pick from the @ list. A blank at an end is not sent. */
  onEdit?: () => void;
};

export function RoomComposer({
  earlier,
  quiet,
  agents,
  busy,
  error,
  modelFailed,
  initialValue = "",
  onSend,
  onEdit,
}: RoomComposerProps) {
  const gate = useHelpGate();
  const [pressed, press] = useState(false);
  const [closed, close] = useState(false);
  const [value, setValue] = useState(initialValue);
  const [caret, setCaret] = useState(initialValue.length);
  const [active, setActive] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [moveCaret, setMoveCaret] = useState<number | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const revision = useRef(0);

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

  const edited = (next: string) => {
    if (next.trim() === value.trim()) return;
    revision.current++;
    onEdit?.();
  };

  const pick = (index: number) => {
    const agent = options?.[index];
    if (!agent || !mention) return;
    const next = insertMention(value, mention, caret, agent.handle);
    gate.reset();
    edited(next.text);
    setValue(next.text);
    setCaret(next.caret);
    setActive(0);
    setMoveCaret(next.caret);
  };

  const warning = gate.read(value, earlier);
  const send = async () => {
    const text = value.trim();
    if (!text) return;
    if (warning) {
      press(true);
      close(false);
      return;
    }
    if (busy) return;
    const sent = revision.current;
    if ((await onSend(text)) && sent === revision.current) {
      gate.reset();
      setValue("");
      setCaret(0);
      setDismissedAt(null);
    }
  };

  return (
    <RoomComposerView
      quiet={quiet}
      help={
        // The numbers stand there from the first word of danger until the last one is gone, also while a message goes out.
        value.trim() &&
        warning && (
          <Help
            hint={warning.hint}
            folded={closed}
            typing={!pressed}
            close={() => {
              gate.close(warning);
              press(false);
              close(true);
              ref.current?.focus();
            }}
          />
        )
      }
      value={value}
      options={options}
      active={safeActive}
      busy={busy}
      error={error}
      modelFailed={modelFailed}
      textareaRef={ref}
      onChange={(v, c) => {
        gate.reset();
        press(false);
        close(false);
        edited(v);
        if (dismissedAt !== null && v.slice(dismissedAt).match(/^@[a-z0-9-]*/)?.[0] !==
          value.slice(dismissedAt).match(/^@[a-z0-9-]*/)?.[0]) setDismissedAt(null);
        setValue(v);
        setCaret(c);
        setActive(0);
      }}
      onCaret={setCaret}
      onPick={pick}
      onSend={send}
      onKeyDown={(event) => {
        // composerKey refuses the other IME case, key code 229, and leaves Shift+Enter to the box.
        if (event.nativeEvent.isComposing) return;
        const act = composerKey(event.key, {
          open: options !== null,
          count: options?.length ?? 0,
          active: safeActive,
          shift: event.shiftKey,
          keyCode: event.nativeEvent.keyCode,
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
