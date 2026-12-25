import { ArrowUp, Mic, Plus, Square } from "lucide-react";
import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import { Button, Select, To } from "@/components/flow/ui";
import { Input } from "@/components/ui/input";
import { Message, MessageContent } from "@/components/ui/message";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_MODEL_ID, type Intensity } from "@/lib/ai/models";
import { ChatArtifactView } from "./ChatArtifact";
import { ReadAloudButton } from "./ReadAloudButton";
import { SourceChips } from "./SourceChips";
import { UploadChips, type UniversalChatViewProps } from "./UniversalChat";

export type CoachTools = {
  storageKey: string;
  mock: boolean;
  text: string;
  write: (text: string) => void;
  panel: string;
  show: (panel: string) => void;
  toggle: (panel: string) => void;
  tools: ReactNode;
  starters: ReactNode;
  storageError: boolean;
};

const effort = { fast: "Quick", think: "Think", super: "Think deeply" };

export function CoachThread({
  coach,
  history,
  phase,
  announcement,
  limited,
  failureCode,
  stop,
  ...props
}: UniversalChatViewProps & {
  coach: CoachTools;
  history: ReactNode;
  onNew: () => void;
  phase: string;
  announcement: string;
  limited: boolean;
  failureCode: string;
  stop: () => void;
}) {
  const { panel, show, toggle, mock, tools, starters } = coach;
  const { turns, input, busy, onSend, onInput, onUpload } = props;
  const box = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [below, mark] = useState(false);
  const last = turns.at(-1);
  const bottom = useCallback(() => {
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
    following.current = true;
    mark(false);
  }, []);
  useLayoutEffect(() => {
    if (panel || props.help) return;
    if (following.current) bottom();
    else if (last?.role === "assistant") mark(true);
  }, [last, panel, props.help, bottom]);
  useLayoutEffect(() => {
    if (panel && thread.current) thread.current.scrollTop = 0;
  }, [panel]);
  function send() {
    box.current?.focus();
    following.current = true;
    onSend();
  }
  const draft = panel === "draft";
  const canSend = !mock && !draft && !busy && !props.uploading && !!input.trim();
  const retryable = !["budget", "bad_input", "bad_model"].includes(failureCode);
  return (
    <>
    {props.help && <div className="coach-space">{props.help}</div>}
    <div hidden={!!props.help} className="coach-space" data-component="UniversalChat">
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement && `Coach: ${announcement}`}
      </span>
      <div className="coach-head">
        <h1>Coach</h1>
        {!mock && (
          <>
            <Button
              className="text"
              disabled={busy || props.uploading}
              aria-expanded={panel === "history"}
              onClick={() => toggle("history")}
            >
              Your chats
            </Button>
            <Button
              className="text"
              disabled={busy || props.uploading}
              onClick={() => {
                following.current = true;
                props.onNew();
              }}
            >
              New chat
            </Button>
          </>
        )}
        <Button
          className="text"
          aria-expanded={panel === "options"}
          onClick={() => toggle("options")}
        >
          Settings
        </Button>
      </div>
      <div
        className="coach-scroll"
        data-component="UniversalThread"
        ref={thread}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (panel) return;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          if (following.current) mark(false);
        }}
      >
        {panel === "history" ? (
          history
        ) : panel ? (
          <>
            {tools}
            {panel === "options" && !mock && (
              <Select
                label="Model"
                value={props.model}
                disabled={busy}
                items={Object.fromEntries(
                  props.models.map((m) => [
                    m.id,
                    (m.id === DEFAULT_MODEL_ID ? "Tempo AI" : m.label) +
                      (m.byok ? " · your key" : ""),
                  ])
                )}
                onChange={(e) => props.onModel(e.target.value)}
              />
            )}
            {panel === "add" && (
              <div className="stack">
                {!mock && (
                  <>
                    <Button
                      onClick={() => file.current?.click()}
                      disabled={busy || props.uploading}
                    >
                      Add a file
                    </Button>
                    <p>Text or Markdown, up to 10 MB. Pictures are kept for later.</p>
                  </>
                )}
                {starters}
              </div>
            )}
          </>
        ) : null}
        <div hidden={!!panel}>
          {limited && <p>This chat opens with the latest 200 messages.</p>}
          {turns.length === 0 && starters}
          {turns.map((turn) => (
            <Message
              key={turn.id}
              className="tp-msg"
              data-role={turn.role}
              align={turn.role === "user" ? "end" : "start"}
            >
              <MessageContent>
                <p className="tp-msg__text" dir="auto">
                  {turn.content}
                </p>
                {turn.role === "assistant" && (
                  <>
                    {turn.artifact && <ChatArtifactView artifact={turn.artifact} />}
                    <div className="coach-used">
                      <span>
                        {[
                          turn.sources?.length ? "Used sources" : "",
                          turn.meta && effort[turn.meta.intensity],
                          turn.meta?.byok && "your key",
                        ].filter(Boolean).join(" · ")}
                      </span>
                      {turn.sources?.length ? <SourceChips sources={turn.sources} /> : null}
                      <ReadAloudButton id={turn.id} text={turn.content} />
                    </div>
                  </>
                )}
              </MessageContent>
            </Message>
          ))}
          {props.cards}
        </div>
        {props.uploading && <output>Adding a file…</output>}
        {props.notice && <p>{props.notice}</p>}
        <UploadChips uploads={props.uploads ?? []} />
      </div>
      {below && !panel && <Button onClick={bottom}>New answer below</Button>}
      {phase && <output aria-live="polite">{phase}</output>}
      {props.error && (
        <div className="line" role="alert">
          {props.error}
          {phase && failureCode === "budget" && <To screen="aiKeys">Add your own key</To>}
          {!busy && phase && retryable && (
            <Button onClick={() => {
              box.current?.focus();
              onSend();
            }}>Try again</Button>
          )}
        </div>
      )}
      {coach.storageError && <p>This browser can’t keep your draft after a reload.</p>}
      <form
        data-component="Composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) send();
        }}
      >
        <Textarea
          ref={box}
          aria-label="Message"
          dir="auto"
          rows={1}
          placeholder="Write to your coach"
          value={input}
          readOnly={busy}
          onChange={(e) => onInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !mock && !draft) {
              e.preventDefault();
              if (canSend && !e.repeat) send();
            }
          }}
        />
        <div className="coach-row">
          {!mock && (
            <Input
              hidden
              aria-label="Choose a file"
              type="file"
              ref={file}
              accept=".txt,.md,.markdown,.png,.jpg,.jpeg,.gif,.webp,.pdf,.docx"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) {
                  show("");
                  onUpload?.(f);
                }
              }}
            />
          )}
          <Button className="quiet-button" aria-label="Add" onClick={() => toggle("add")}>
            <Plus />
          </Button>
          {!mock && (
            <Select
              label="How hard it thinks"
              items={effort}
              value={props.intensity}
              disabled={busy}
              onChange={(e) => props.onIntensity(e.target.value as Intensity)}
            />
          )}
          <Button
            className="quiet-button voice-off"
            aria-label="Voice · Not on yet"
            onClick={() => toggle("voice")}
          >
            <Mic />
            Not on yet
          </Button>
          {busy && phase ? (
            <Button
              key="stop"
              aria-label="Stop"
              onClick={(event) => {
                event.preventDefault();
                box.current?.focus();
                stop();
              }}
            >
              <Square />
            </Button>
          ) : (
            <Button
              key="send"
              className="primary"
              type="submit"
              aria-label="Send"
              disabled={!canSend}
            >
              <ArrowUp />
            </Button>
          )}
        </div>
        {mock && <small>Live replies · Not on yet. Chat is off in practice.</small>}
      </form>
    </div>
    </>
  );
}
