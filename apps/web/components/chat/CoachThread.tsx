import { MessageBox, Quiet, Choice } from "../look";
import { useNewLook } from "../look/mark";
import { crisis, phoneLine } from "@/lib/ai/crisis";
import { MEDICINE_LINES, talkOf } from "@/lib/ai/dose";
import { AtPicker, AtWords } from "@/components/parts/links/Door";
import { useRangeEditor } from "@/lib/i18n/ranges";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { MakeTask } from "@/components/parts/agent-give/Door";
import { AnswerText, ReplyHelp } from "@/components/coach-crisis/Help";
import { ArrowUp, Plus, Square, Settings, History, MessagesSquare, SquarePen } from "lucide-react";
import { lazy, Suspense, type ReactNode, useContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { StopLink } from "@/components/flow/StopLink";
import { Button, Context, Select, To } from "@/components/flow/ui";
import { Input } from "@/components/ui/input";
import { Message, MessageContent } from "@/components/ui/message";
import { Textarea } from "@/components/ui/textarea";
import { answerWords } from "@/lib/sources/search";
import { keepTaskLabel } from "@/lib/ai/keep-task";
import { answerName } from "@/lib/ai/answers";
import { type Intensity } from "@/lib/ai/models";
import { ReviewChecklist } from "./checklist";
import { LazyArtifact } from "./LazyArtifact";
import { ReadAloudButton } from "./ReadAloudButton";
import { SourceChips } from "./SourceChips";
import { PartAnswer } from "../parts/answers/Door";
import { AnswerTools, AnswerUsage, CalendarNote, UploadChips, type UniversalChatViewProps } from "./UniversalChat";

// Reserve space for both phone targets independently of the scrollable controls.
// A phone keyboard can pan and shrink only the visual viewport.
function Contacts({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const contacts = ref.current!;
    const space = contacts.parentElement!;
    const pane = space.closest<HTMLElement>(".content, .side-coach");
    const view = window.visualViewport;
    const reading = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && !!space.closest('html[data-look="glass"]');
    let sentence: Element | null = null;
    function fit() {
      const start = view?.offsetTop ?? 0;
      const line = contacts.querySelector('a[href^="tel:"]')?.closest("p") ?? null;
      // Changing from the short reminder to a warning must not inherit a scroll offset.
      if (reading && line && sentence !== line) {
        sentence = line;
        contacts.scrollTop = 0;
        if (pane) pane.scrollTop = 0;
      }
      const bounds = pane?.getBoundingClientRect();
      const end = Math.min(start + (view?.height ?? innerHeight), bounds?.bottom ?? innerHeight);
      const top = space.getBoundingClientRect().top;
      space.style.paddingTop = Math.max(0, start - top + (reading && start > 0 ? 2 : 0)) + "px";
      const padding = pane ? parseFloat(getComputedStyle(pane).paddingBottom) : 0;
      space.style.height = Math.max(0, end - top - padding) + "px";
      const high = Math.ceil(line?.getBoundingClientRect().height ?? 0);
      contacts.style.setProperty("--phone-height", high + "px");
      // Where no button fits below the sentence, it scrolls with the card. The bar beside the field then has the numbers.
      const button = Math.max(44, ...Array.from(contacts.querySelectorAll("button"), (el) => el.offsetHeight));
      contacts.toggleAttribute("data-tight", contacts.clientHeight < high + button + 4);
    }
    if (pane) pane.scrollTop = 0;
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(contacts.firstElementChild!);
    const changed = reading ? new MutationObserver(fit) : null;
    changed?.observe(contacts.firstElementChild!, { childList: true, subtree: true });
    if (pane) observer.observe(pane);
    view?.addEventListener("resize", fit);
    view?.addEventListener("scroll", fit);
    return () => {
      changed?.disconnect();
      observer.disconnect();
      view?.removeEventListener("resize", fit);
      view?.removeEventListener("scroll", fit);
      space.style.removeProperty("padding-top");
      space.style.removeProperty("height");
    };
  }, []);
  return (
    <div ref={ref} className="coach-contacts">
      <div>{children}</div>
    </div>
  );
}

export function VoiceUnavailable() {
  return <output>Voice is unavailable. You can still type.</output>;
}

const DeviceVoice = process.env.NEXT_PUBLIC_TEMPO_DEVICE_VOICE === "1" || process.env.NEXT_PUBLIC_TEMPO_AVATARS === "1"
  ? lazy(() => import("../coach/voice/DeviceVoice").then(
      module => ({ default: module.DeviceVoice }),
      () => ({ default: VoiceUnavailable }),
    ))
  : null;

export type DraftReason = "sent" | "edited" | "message" | "checklist" | "reset";

export type CoachTools = {
  storageKey: string;
  stepHelp?: ReactNode;
  mock: boolean;
  text: string;
  write: (text: string, reason: DraftReason, items?: string[]) => void;
  panel: string;
  show: (panel: string) => void;
  showMessages: () => void;
  toggle: (panel: string) => void;
  tools: (unread: boolean, stopForHelp: () => boolean) => ReactNode;
  starters: (waiting: boolean) => ReactNode;
  storageError: boolean;
  actionSaved?: string;
};

const effort = { fast: "Quick", think: "Think", super: "Think deeply" };

export function CoachThread({
  coach,
  history,
  inlineHelp,
  askVoice,
  stopForHelp,
  phase,
  announcement,
  limited,
  failureCode,
  stop,
  ...props
}: UniversalChatViewProps & {
  coach: CoachTools;
  undo?: ReactNode;
  history: ReactNode;
  inlineHelp?: ReactNode;
  askVoice: (signal: AbortSignal) => Promise<string | undefined>;
  stopForHelp: () => boolean;
  onNew: () => void;
  phase: string;
  announcement: string;
  limited: boolean;
  failureCode: string;
  stop: () => void;
}) {
  const { panel, show, toggle, mock, tools, starters } = coach;
  const flow = useContext(Context);
  const fresh = useNewLook() && !coach.stepHelp;
  const [expanded, expand] = useState<Set<string>>(() => new Set());
  const continuing = useRef<string | null>(null);
  const { turns, input, busy, onSend, onInput, onUpload } = props;
  const avatars = process.env.NEXT_PUBLIC_TEMPO_AVATARS === "1";
  // The advice of an open step goes before numbers that were folded in the message.
  const contacts = !props.help && ((props.folded && coach.stepHelp) || inlineHelp || coach.stepHelp);
  const voice = !!DeviceVoice && !mock && (!busy || panel === "voice") && !props.uploading && !props.help && (!inlineHelp || props.folded);
  const editor = useRangeEditor(input, value => {
    setConflict(false);
    onInput(value, "edited");
  });
  const box = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [below, mark] = useState(false);
  const last = turns.at(-1);
  const [unread, setUnread] = useState(false);
  const wasHelping = useRef(false);
  const previousPanel = useRef(panel);
  useLayoutEffect(() => {
    const asking = !!(props.help || inlineHelp) && !props.folded;
    if (wasHelping.current && !asking) box.current?.focus();
    else if (previousPanel.current && !panel && document.activeElement === document.body)
      box.current?.focus({ preventScroll: true });
    previousPanel.current = panel;
    wasHelping.current = asking;
  }, [panel, props.help, inlineHelp, props.folded]);
  const bottom = useCallback(() => {
    const el = thread.current;
    if (el && getComputedStyle(el).overflowY === "visible")
      box.current?.form?.scrollIntoView({ block: "end" });
    else if (el) {
      const newest = (PartAnswer || el.closest("[data-reading-chat]")) && Array.from(el.querySelectorAll<HTMLElement>(".tp-msg")).at(-1);
      el.scrollTop = newest && newest.dataset.role === "assistant"
        ? el.scrollTop + newest.getBoundingClientRect().top - el.getBoundingClientRect().top
        : el.scrollHeight;
    }
    following.current = true;
    mark(false);
  }, []);
  useLayoutEffect(() => {
    if (panel || props.help) return;
    if (!last) {
      mark(false);
      if (thread.current && getComputedStyle(thread.current).overflowY === "visible")
        box.current?.form?.scrollIntoView({ block: "nearest" });
    } else if (following.current) bottom();
    else if (last.role === "assistant") mark(true);
  }, [last, panel, props.help, bottom]);
  useLayoutEffect(() => {
    if (props.error && !panel && following.current) bottom();
  }, [props.error, panel, bottom]);
  useLayoutEffect(() => {
    const el = thread.current;
    if (!el) return;
    if (panel) {
      el.scrollTop = 0;
      if (el.parentElement?.classList.contains("coach-controls")) el.parentElement.scrollTop = 0;
      else if (getComputedStyle(el).overflowY === "visible") el.scrollIntoView({ block: "start" });
      if (panel === "history") following.current = true;
    } else setUnread(false);
  }, [panel]);
  const previous = useRef(last);
  useLayoutEffect(() => {
    if (panel && last !== previous.current && last?.role === "assistant") setUnread(true);
    previous.current = last;
  }, [panel, last]);
  useLayoutEffect(() => {
    const el = thread.current;
    if (!el || panel || props.help) return;
    // In short windows the enclosing page scrolls instead of the thread.
    const paper = el.closest(".content");
    function track() {
      const form = box.current?.form;
      if (!el || !form || getComputedStyle(el).overflowY !== "visible") return;
      const edge = Math.min(innerHeight, paper?.getBoundingClientRect().bottom ?? innerHeight);
      following.current = form.getBoundingClientRect().bottom <= edge + 24;
      if (following.current) mark(false);
    }
    paper?.addEventListener("scroll", track);
    window.addEventListener("scroll", track);
    return () => {
      paper?.removeEventListener("scroll", track);
      window.removeEventListener("scroll", track);
    };
  }, [panel, props.help]);
  function send() {
    box.current?.focus();
    following.current = true;
    coach.showMessages();
    onSend();
  }
  // Use the ordinary draft, review and submit path, including the help gate.
  useEffect(() => {
    if (!continuing.current) return;
    const words = continuing.current;
    continuing.current = null;
    if (input === words && !panel && !busy) box.current?.form?.requestSubmit();
  }, [input, panel, busy]);
  const [conflict, setConflict] = useState(false);
  useEffect(() => {
    if (!conflict) return;
    const timer = setTimeout(() => setConflict(false), 4000);
    return () => clearTimeout(timer);
  }, [conflict]);
  function answerDetails(turn: (typeof turns)[number]) {
    return (
      <>
        <CalendarNote line={turn.calendarLine} />
        {turn.artifact && (
          <ReviewChecklist.Provider value={busy || props.uploading ? null : items => {
            if (input) return setConflict(true);
            setConflict(false);
            coach.write(items.join("\n"), "checklist", items);
            show("draft");
          }}>
            <LazyArtifact artifact={turn.artifact} />
          </ReviewChecklist.Provider>
        )}
      </>
    );
  }
  function keepTask(text: string) {
    const label = keepTaskLabel(text);
    if (!label) return null;
    return (
      <Button
        className="link"
        aria-disabled={busy || props.uploading}
        onClick={() => {
          if (busy || props.uploading) return;
          if (input && input.trim() !== text) return setConflict(true);
          setConflict(false);
          onInput(text, "message");
          show("draft");
        }}
      >
        {label}
      </Button>
    );
  }
  const draft = panel === "draft";
  const empty = !input.trim();
  const off = mock || draft || busy || !!props.uploading;
  const canSend = !off && !empty;
  // How often Send was pressed with nothing in the field. Each time the words are new, so they are read out again.
  const [pressed, press] = useState(0);
  useEffect(() => {
    if (!empty) press(0);
  }, [empty]);
  const failed = (!!props.error && phase === "Answer failed.") || !!last?.modelFailed;
  // On a small phone the failure and its actions scroll with the answer.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 360px)");
    const resize = () => setCompact(phone.matches);
    resize();
    phone.addEventListener("change", resize);
    return () => phone.removeEventListener("change", resize);
  }, []);
  const inThread = compact && failed && !panel;
  const retryable = !["setup", "budget", "bad_input", "bad_model", "first_words"].includes(failureCode);
  const budgetText = failureCode === "budget" ? { fontSize: "max(18px, 1em)" } : undefined;
  const Action = fresh ? Quiet : Button;
  const feedback = (
    <>
      {phase && !(fresh && props.error) && <output style={budgetText} aria-live="polite">{phase}</output>}
      {props.error && (
        <div className="line" role="alert" style={budgetText}>
          {props.error}
          {phase && failureCode === "first_words" && <a href="#first-words">Review how AI works</a>}
          {phase && failureCode === "budget" && (props.stopped ? <StopLink stop={props.stopped} /> : <To screen="aiKeys">Add your own key</To>)}
          {!busy && phase && props.ownFailed && <Button onClick={() => onSend(true)}>Use Tempo this time</Button>}
          {!busy && phase && retryable && (
            <Action onClick={() => {
              box.current?.focus();
              coach.showMessages();
              onSend();
            }}>Try again</Action>
          )}
        </div>
      )}
      {failed && panel !== "step" && (
        <div className="line">
          <HelpDoor failure />
          <Button onClick={() => show("step")}>I’m stuck</Button>
          <Button onClick={() => show("ground")}>Grounding exercise</Button>
        </div>
      )}
    </>
  );
  const writing = (
    <>
      <AtPicker box={box} />
      <Textarea
        ref={box}
        aria-label="Message"
        dir="auto"
        rows={1}
        placeholder={fresh ? "Message" : "Write to your coach"}
        {...editor}
        readOnly={busy}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229 && !mock && !draft) {
            e.preventDefault();
            if (canSend && !e.repeat) send();
          }
        }}
      />
    </>
  );
  const fileInput = (
    !mock && (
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
    )
  );
  const provider = (
    flow ? <To className="text" screen="aiKeys" aria-label="Who answers?" title="Who answers?">
        <MessagesSquare aria-hidden="true" /><span>Who answers?</span>
      </To> : <a href="/settings/ai-keys" aria-label="Who answers?" title="Who answers?">
        <MessagesSquare aria-hidden="true" /><span>Who answers?</span>
      </a>
  );
  const settings = (
    <Action
      className="text" aria-label="Settings" title="Settings"
      aria-expanded={panel === "options"}
      onClick={() => toggle("options")}
    >
      <Settings aria-hidden="true" /><span>Settings</span>
    </Action>
  );
  const thinking = (
    !mock && (
      <Select
        label="How hard it thinks"
        items={effort}
        value={props.intensity}
        disabled={busy}
        onChange={(e) => props.onIntensity(e.target.value as Intensity)}
      />
    )
  );
  return (
    <>
    {props.help && <div className="coach-space"><Contacts>{props.help}</Contacts></div>}
    <div hidden={!!props.help} className="coach-space" data-reading-chat={fresh && !contacts && !props.help || undefined} data-component="UniversalChat"
      style={contacts ? { flex: "none", minHeight: 0 } : undefined}>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement && `Coach: ${announcement}`}
      </span>
      {/* Keep the size container stable inside the workspace fieldset. */}
      {contacts && <Contacts>{contacts}</Contacts>}
      <div className={contacts ? "coach-controls" : undefined} style={contacts ? undefined : { display: "contents" }}>
      <div className="coach-head">
        {conflict && <output className="coach-draft-warning">Finish your current draft first.</output>}
        <h1>Coach</h1>
        {!fresh && provider}
        {!mock && (
          <>
            <Action
              className="text" aria-label="Your chats" title="Your chats"
              disabled={busy || props.uploading}
              aria-expanded={panel === "history"}
              onClick={() => toggle("history")}
            >
              <History aria-hidden="true" /><span>Your chats</span>
            </Action>
            <Action
              className="text" aria-label="New chat" title="New chat"
              disabled={busy || props.uploading}
              onClick={() => {
                following.current = true;
                coach.showMessages();
                props.onNew();
              }}
            >
              <SquarePen aria-hidden="true" /><span>New chat</span>
            </Action>
          </>
        )}
        {(!fresh || !!contacts) && settings}
      </div>
      <div
        className="coach-scroll"
        style={contacts && panel === "add" ? { flexShrink: 0 } : undefined}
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
            {tools(unread, stopForHelp)}
            {panel === "voice" && voice && DeviceVoice && (
              <Suspense fallback={null}>
                {avatars && !crisis(input, []) && <div><div data-voice-guides /></div>}
                <DeviceVoice
                  key={coach.storageKey}
                  ask={askVoice}
                  draft={input}
                  earlier={talkOf(turns.slice(-20), turn => turn.content, turn => turn.role === "user").words}
                />
              </Suspense>
            )}
            {panel === "add" && (
              <div className={fresh ? "stack coach-options" : "stack"}>
                {fresh && <>{!contacts && settings}{provider}{thinking}</>}
                {!mock && (
                  <>
                    {voice && <Button className="text" style={{ fontSize: "1.125rem" }} onClick={() => show("voice")}>
                      Voice preview
                    </Button>}
                    <Action
                      onClick={() => file.current?.click()}
                      disabled={busy || props.uploading}
                    >
                      Add a file
                    </Action>
                    <p>Text or Markdown, up to 10 MB. Pictures are kept for later.</p>
                  </>
                )}
                {starters(busy)}
              </div>
            )}
          </>
        ) : null}
        <div hidden={!!panel}>
          {limited && <p>This chat opens with the latest 200 messages.</p>}
          {turns.length === 0 && (!fresh || !panel) && starters(busy)}
          {turns.map((turn, index) => {
            const credit = turn.role === "assistant" && <span>
              {[
                turn.sources?.length ? "Used sources" : "",
                turn.meta?.provider ? answerName(turn.meta.provider, turn.meta.model)
                  : turn.meta && (turn.meta.byok ? effort[turn.meta.intensity]
                    : answerName("tempo", turn.meta.intensity === "fast" ? "quick" : "deep")),
                turn.meta?.byok && (turn.meta.key?.label || "your key"),
              ].filter(Boolean).join(" · ")}
            </span>;
            const ordinary = fresh && turn.role === "assistant" && !turn.content.includes(MEDICINE_LINES)
              && !turn.content.split("\n").some(phoneLine);
            const folded = ordinary && !expanded.has(turn.id) && (turn.content.length > 900 || turn.content.split("\n").length > 16);
            const more = /[א-ת]/.test(turn.content) ? "להמשיך" : "Go on";
            return (
            <Message
              key={turn.id}
              className="tp-msg"
              data-role={turn.role}
              data-shortened={folded || undefined}
              data-ordinary={ordinary || undefined}
              data-hebrew={fresh && turn.role === "user" && /^[^a-zא-ת]*[א-ת]/i.test(turn.content) || undefined}
              align={turn.role === "user" ? "end" : "start"}
            >
              <MessageContent>
                {PartAnswer && turn.role === "assistant" ? (
                <Suspense fallback={<><AnswerText text={turn.content} sources={turn.sources}/><ReplyHelp text={turn.content}/>{credit}</>}>
                  <AnswerTools turn={turn} blocked={!!props.help || !!inlineHelp} draft={input}
                    question={!busy && turns[index-1]?.role === "user" ? turns[index-1].content : undefined}
                    retry={text => props.onInput(text, "message")}>
                    {answerDetails(turn)}
                    {credit}
                  </AnswerTools>
                </Suspense>
              ) : <><p className="tp-msg__text" dir="auto">
                  {turn.role === "assistant" ? <AnswerText text={turn.content} sources={turn.sources} /> : <AtWords text={turn.content} />}
                </p>
                {turn.role === "user" && keepTask(turn.content)}
                {turn.role === "assistant" && (
                  <>
                    <ReplyHelp text={turn.content} />
                    {answerDetails(turn)}
                    <div className="coach-used">
                      {credit}
                      {turn.sources?.length ? <SourceChips sources={turn.sources} /> : null}
                      <ReadAloudButton id={turn.id} text={answerWords(turn.content, turn.sources)} />
                    </div>
                  </>
                )}
              </>}
                {folded && <Quiet className="coach-expand" onClick={() => expand(ids => new Set(ids).add(turn.id))}>
                  {more === "Go on" ? "Read more" : "לקרוא עוד"}
                </Quiet>}
                {ordinary && turn.cut && last === turn && !folded && (
                  <Choice disabled={off || !!input || !!contacts} onClick={() => {
                    continuing.current = more;
                    onInput(more, "message");
                  }}>{more}</Choice>
                )}
                {!props.help && !inlineHelp && <AnswerUsage turn={turn} />}
                {!busy && turn.role === "assistant" && props.chatId && <MakeTask origin="coach" thread={props.chatId} id={turn.id} text={turn.content} folded={index < turns.length - 1} />}
              </MessageContent>
            </Message>
            );
          })}
          {props.recovery}
          {props.cards}
        </div>
        {props.review}
        {props.uploading && <output>Adding a file…</output>}
        {props.notice && <p>{props.notice}</p>}
        <UploadChips uploads={props.uploads ?? []} />
        {inThread && feedback}
      </div>
      {below && !panel && <Button className="coach-below" onClick={bottom}>New answer below</Button>}
      {coach.actionSaved && <output>{coach.actionSaved}</output>}
      {!inThread && feedback}
      {props.undo}
      {coach.storageError && <p>This browser can’t keep your draft after a reload.</p>}
      {fresh ? (
        <MessageBox data-component="Composer" label="Message" value={input} onChange={value => onInput(value, "edited")}
          editor={writing} onSend={send} sendDisabled={off} busy={busy && !!phase}
          onStop={() => { box.current?.focus(); stop(); }}
          tools={<div className="coach-row">{fileInput}</div>}>
          <Quiet aria-label="Add" title="Chat tools" aria-description="Open chat tools" aria-expanded={panel === "add"} onClick={() => toggle("add")}><Plus aria-hidden="true" size={22} /><span>Add</span></Quiet>
          {!failed && panel !== "step" && <HelpDoor />}
        </MessageBox>
      ) : <>
      <small className="coach-keys">{draft || mock ? "Enter starts a new line." : "Enter sends. Shift + Enter adds a line."}</small>
      <form
        data-component="Composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) send();
          else if (!off) press((n) => n + 1);
        }}
      >
        {writing}
        <div className="coach-row">
          {fileInput}
          <Button className="quiet-button" aria-label="Add" onClick={() => toggle("add")}>
            <Plus />
          </Button>
          {thinking}
          {!failed && panel !== "step" && <HelpDoor />}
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
              disabled={off}
              disabledReason={mock ? "Chat is off in practice." : draft ? "Finish drafting first." : undefined}
            >
              <ArrowUp />
            </Button>
          )}
          {!off && empty && pressed > 0 && <small key={pressed} role="alert">Write a message first.</small>}
        </div>
      </form>
      </>}
      </div>
    </div>
    </>
  );
}
