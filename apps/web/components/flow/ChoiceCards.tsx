"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnswerText, Help, HelpLines, useHelpGate } from "@/components/coach-crisis/Help";
import { MEDICINE_LINES, namesMedicine } from "@/lib/ai/dose";
import { Area, Button, Field } from "./ui";

const questions = ["What would you gain?", "What might be hard?", "What would be good enough?"];

type Choice = { name: string; reasons: string[] };

function Compare({
  choices,
  setChoices,
  blockedStep,
  heading,
}: {
  choices: Choice[];
  setChoices: (next: Choice[]) => void;
  blockedStep: number;
  heading: React.RefObject<HTMLHeadingElement | null>;
}) {
  const [step, setStep] = useState(0);
  const [picked, pick] = useState<number>();
  const active = choices[2].name.trim() ? choices : choices.slice(0, 2);
  const names = active.map(({ name }, i) =>
    active.some((other, j) => j !== i && other.name.trim() === name.trim())
      ? `Choice ${i + 1}: ${name}`
      : name
  );
  const review = step > questions.length;
  const medicine = active.some(({ name, reasons }) => namesMedicine([name, ...reasons].join("\n")));
  const ready = active.every(({ name }) => name.trim());

  function edit(index: number, value: string) {
    const next = choices.slice();
    const item = next[index];
    if (step === 0) {
      next[index] = { ...item, name: value };
    } else {
      const reasons = item.reasons.slice();
      reasons[step - 1] = value;
      next[index] = { ...item, reasons };
    }
    setChoices(next);
  }

  function move(next: number) {
    pick(undefined);
    setStep(next);
  }

  const previousStep = useRef(step);
  useLayoutEffect(() => {
    if (previousStep.current !== step) heading.current?.focus();
    previousStep.current = step;
  }, [step, heading]);

  return (
    <div className="stack">
      <h2 ref={heading} tabIndex={-1}>
        {review ? "Your reasons" : step ? questions[step - 1] : "What are your choices?"}
      </h2>
      {!step ? (
        choices.map((choice, i) => (
          <Field
            key={i}
            label={i === 2 ? "Choice 3 (optional)" : `Choice ${i + 1}`}
            value={choice.name}
            onChange={(e) => edit(i, e.target.value)}
          />
        ))
      ) : review ? (
        <>
          <p>Pick one if you like. Good enough is fine.</p>
          <div className="tiles">
            {active.map(({ reasons }, i) => (
              <section key={i} aria-label={names[i]}>
                <h3 dir="auto">{names[i]}</h3>
                {reasons.map(
                  (reason, j) =>
                    reason.trim() && (
                      <div key={questions[j]}>
                        <small>{questions[j]}</small>
                        <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>
                          {reason}
                        </p>
                      </div>
                    )
                )}
                <Button aria-pressed={picked === i} onClick={() => pick(i)}>
                  {picked === i ? "Chosen" : "Choose"} <bdi>{names[i]}</bdi>
                </Button>
              </section>
            ))}
          </div>
          <Button aria-pressed={picked === -1} onClick={() => pick(-1)}>
            Good enough
          </Button>
          <output>
            {picked !== undefined &&
              (picked === -1 ? (
                "Good enough for now."
              ) : (
                <>
                  You chose <bdi>{names[picked]}</bdi>.
                </>
              ))}
          </output>
        </>
      ) : (
        <>
          <p className="quiet">Question {step} of 3. Leave any answer blank.</p>
          {active.map(({ reasons }, i) => (
            <Area
              key={`${step}-${i}`}
              label={names[i]}
              rows={2}
              value={reasons[step - 1]}
              onChange={(e) => edit(i, e.target.value)}
            />
          ))}
        </>
      )}
      {medicine && <AnswerText text={MEDICINE_LINES} />}
      <div className="row">
        {step > 0 && <Button onClick={() => move(step - 1)}>Back</Button>}
        {!review && blockedStep !== step && (
          <Button
            className="primary"
            disabled={!ready}
            disabledReason="Enter two choices first."
            onClick={() => move(step + 1)}
          >
            {step === questions.length ? "Compare choices" : "Next"}
          </Button>
        )}
      </div>
    </div>
  );
}

export type MessageSuggestions = {
  message: string;
  readings: readonly string[];
  replies?: readonly string[];
};

function Replies({
  readings,
  replies,
  draft,
  write,
  editor,
  blocked,
}: {
  editor: React.RefObject<HTMLTextAreaElement | null>;
  blocked: boolean;
  readings: string[];
  replies: string[];
  draft: string;
  write: (value: string) => void;
}) {
  const [selected, select] = useState<number>();
  // Reset only the selection when options change. Keep the editor and caret mounted.
  const optionsKey = JSON.stringify([readings, replies]);
  const [previous, remember] = useState(optionsKey);
  if (previous !== optionsKey) {
    remember(optionsKey);
    select(undefined);
  }
  const reply = selected === undefined ? draft : replies[selected];
  return (
    <>
      {(!blocked || readings.length > 0) && (readings.length ? (
        <>
          <h3>Possible readings</h3>
          <div className="tiles">
            {readings.map((reading, i) => (
              <section key={i} dir="auto" style={{ whiteSpace: "pre-wrap" }}>
                {reading}
              </section>
            ))}
          </div>
        </>
      ) : (
        <p>There are no readings for this message.</p>
      ))}
      {replies.length > 0 && <h3>Pick a reply</h3>}
      {replies.map((words, i) => (
        <Button
          key={i}
          aria-pressed={i === selected}
          onClick={() => select(selected === i ? undefined : i)}
        >
          <bdi style={{ whiteSpace: "pre-wrap" }}>{words}</bdi>
        </Button>
      ))}
      {selected !== undefined && reply && <>
        <Area label="Your reply" readOnly value={reply} rows={2} />
        {!blocked && <CopyReply key={reply} reply={reply} />}
      </>}
      <Area
        ref={editor}
        label={selected === undefined ? "Your reply" : "Your own reply"}
        value={draft}
        rows={2}
        onChange={(e) => {
          select(undefined);
          write(e.target.value);
        }}
      />
      {!blocked && selected === undefined && draft.trim() && (
        <CopyReply key={draft} reply={draft} />
      )}
    </>
  );
}

function CopyReply({ reply }: { reply: string }) {
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(reply);
      setStatus("Copied.");
    } catch {
      setStatus("Select the reply and copy it by hand.");
    }
  }

  return (
    <>
      <Button className="primary" onClick={copy}>
        Copy reply
      </Button>
      <output>{status}</output>
    </>
  );
}

function options(lines: readonly string[] = []) {
  const unique = new Map<string, string>();
  for (const line of lines) {
    const key = line.trim();
    if (key && !unique.has(key)) unique.set(key, line);
    if (unique.size === 3) break;
  }
  return [...unique.values()];
}

// Only when help mounts beside a field, keep both links in view without taking focus.
function showHelpLinks(container: HTMLDivElement | null) {
  // A same-tab tel: navigation runs both the card and host reload guards.
  container?.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]').forEach((link) => {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  });
  const links = container?.querySelectorAll('a[href^="tel:"]');
  links?.item(links.length - 1)?.scrollIntoView({
    block: "nearest",
    behavior: "instant",
  });
}

type CardFields = Record<string, string>;

// The host owns account-scoped tab drafts. Only typed fields cross this boundary.
export function ChoiceCards({
  suggestions,
  initialFields = {},
  onFieldsChange,
}: {
  suggestions?: MessageSuggestions;
  initialFields?: CardFields;
  onFieldsChange?: (fields: CardFields) => void;
}) {
  const [talk, setTalk] = useState(false);
  const [fields, setFields] = useState(initialFields);
  const { message = "", draft = "" } = fields;
  const choices = [0, 1, 2].map((i) => ({
    name: fields[`choice${i}`] ?? "",
    reasons: questions.map((_, j) => fields[`reason${i}.${j}`] ?? ""),
  }));

  function edit(changes: CardFields) {
    const next = { ...fields, ...changes };
    setFields(next);
    onFieldsChange?.(next);
  }

  function setChoices(next: Choice[]) {
    const changes: CardFields = {};
    next.forEach(({ name, reasons }, i) => {
      changes[`choice${i}`] = name;
      reasons.forEach((value, j) => {
        changes[`reason${i}.${j}`] = value;
      });
    });
    edit(changes);
  }

  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const choiceGates = [useHelpGate(), useHelpGate(), useHelpGate(), useHelpGate()];
  const draftGate = useHelpGate();
  const messageGate = useHelpGate();

  // Keep checking each step even when its fields are off screen.
  const steps = [
    choices.map(({ name }) => name),
    ...questions.map((_, i) => choices.map(({ reasons }) => reasons[i])),
  ];
  const dirty = Boolean(message || draft || steps.some((fields) => fields.some(Boolean)));
  // Guard accidental reloads even if the host cannot retain the draft.
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const warnings = steps.map((fields, i) => choiceGates[i].read(fields.join("\n")));
  const choiceWarning = warnings.find((item) => item && !item.hint) ?? warnings.find(Boolean);
  const match = message.trim() && suggestions?.message === message ? suggestions : undefined;
  const supplied = [...(match?.readings ?? []), ...(match?.replies ?? [])];
  // Check each option on its own too. Context from another option must
  // never turn a clear emergency into a dismissible warning.
  const urgent = supplied.map((line) => messageGate.read(line)).find((item) => item && !item.hint);
  const messageWarning = urgent ?? messageGate.read(message, [], supplied.join("\n"));
  const draftWarning = draftGate.read(draft);
  const pending = [draftWarning, messageWarning, choiceWarning];
  const warning = pending.find((item) => item && !item.hint) ?? pending.find(Boolean);
  const editingWarning = warning && warning === draftWarning;
  const medicine = namesMedicine(message) || namesMedicine(draft) || supplied.some((line) => namesMedicine(line));
  const candidates = options(match?.readings);
  const readings = candidates.length >= 2 ? candidates : [];
  const replies = readings.length ? options(match?.replies) : [];

  function close() {
    if (!warning) return;
    if (editingWarning) draftGate.close(warning);
    else if (warning === choiceWarning) choiceGates[warnings.indexOf(warning)].close(warning);
    else messageGate.close(warning);
    (talk ? (editingWarning ? editor : input) : heading).current?.focus();
  }

  // Keep the editor and already supplied quotes beside the phone numbers.
  // Never copy a reply or display a separate warning as a suggestion.
  const messageHelp = warning === messageWarning && warning?.line && message.trim() &&
    messageGate.read(message)?.line === warning.line &&
    supplied.every(line => line.includes(message) && !messageGate.read(line.replaceAll(message, "")))
    ? warning.line : undefined;
  const hideOptions = (warning && !messageHelp) || medicine;
  const notice = warning && (
    <div ref={showHelpLinks}>
      {messageHelp ? (
        <div role="alert">
          <h3>Help is available</h3>
          <HelpLines line={messageHelp} />
        </div>
      ) : <Help typing line={warning.line} hint={warning.hint} close={warning.hint ? close : undefined} />}
    </div>
  );

  return (
    <div className="stack">
      <div className="row">
        <Button aria-pressed={!talk} onClick={() => setTalk(false)}>
          Help me choose
        </Button>
        <Button aria-pressed={talk} onClick={() => setTalk(true)}>
          Read a message
        </Button>
      </div>
      {!talk && notice}
      <div hidden={talk}>
        <Compare
          choices={choices}
          setChoices={setChoices}
          heading={heading}
          blockedStep={choiceWarning ? warnings.indexOf(choiceWarning) : -1}
        />
      </div>
      <div hidden={!talk}>
        <div className="stack">
          <h2>Read a message</h2>
          <p>Nothing is sent.</p>
          <Area
            ref={input}
            label="Paste or type the message"
            value={message}
            onChange={(e) => {
              edit({ message: e.target.value });
              messageGate.reset();
            }}
          />
          {talk && !editingWarning && notice}
          {medicine && <AnswerText text={MEDICINE_LINES} />}
          {messageHelp && !readings.length && <p>There are no readings for this message.</p>}
          {(message.trim() || draft) && (!warning || editingWarning || messageHelp) && (
            <Replies
              key={message}
              editor={editor}
              blocked={!!warning || medicine}
              readings={hideOptions ? [] : readings}
              replies={hideOptions ? [] : replies}
              draft={draft}
              write={(value) => {
                draftGate.reset();
                edit({ draft: value });
              }}
            />
          )}
          {talk && editingWarning && notice}
        </div>
      </div>
    </div>
  );
}
