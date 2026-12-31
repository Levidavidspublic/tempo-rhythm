import { useContext, useEffect, useState } from "react";
import { Area, Button, Field, Select } from "@/components/flow/ui";
import { Drafts } from "@/components/flow/Pages";
import { AnswerText, Help, useHelpGate } from "@/components/coach-crisis/Help";
import { HelpFirst } from "@/components/flow/JobTeam";
import { FilePicker } from "@/lib/self/BringIn";
import { useVoice } from "@/lib/guide/voice";
import type { Line } from "@/lib/parts/skills/engine";
import type { Question, Skill } from "@/lib/parts/skills/library";
import { boundary, fixedHelp, urgency } from "@/lib/parts/skills/safety";
import { localReader, type Proposal } from "@/lib/parts/skills/report";

const draftPrefix = "tempo:coach:skills:";

export function useClearAnswers() {
  const drafts = useContext(Drafts);
  return (scope: "question:" | `practice:${string}:`) => {
    if (!drafts) return;
    for (const key of drafts.pages.keys()) {
      if (key.startsWith(draftPrefix + scope)) drafts.pages.delete(key);
    }
    drafts.flush();
  };
}

// Use the Workspace tab lifetime, verified account and sign-out cleanup.
export function useSkillDraft<T>(scope: string, initial: T) {
  const drafts = useContext(Drafts);
  const key = draftPrefix + scope;
  const [value, set] = useState<T>(() => {
    const text = drafts?.pages.get(key)?.body;
    try {
      return text ? JSON.parse(text) : initial;
    } catch {
      return initial;
    }
  });
  function write(next: T) {
    set(next);
    if (!drafts) return;
    if (next === initial) drafts.pages.delete(key);
    else drafts.pages.set(key, {
      title: "", body: JSON.stringify(next), inline: "", base: { title: "", body: "" },
    });
    drafts.flush();
  }
  return [value, write] as const;
}

export function Limit({ text, close }: { text: string; close: () => void }) {
  return (
    <div className="practiceLimit">
      <p role="alert"><AnswerText text={text} /></p>
      <Button onClick={close}>Close</Button>
    </div>
  );
}

export type Stop = (reason: string) => void;
export function Answer({
  prompt,
  scope,
  submit: send,
  stop,
  q,
  read = false,
}: {
  prompt: string;
  scope: string;
  submit: (words: string[], privateWords?: string[]) => void;
  stop: Stop;
  q?: Question;
  read?: boolean;
}) {
  const [draft, write] = useSkillDraft<{ words: string; picked: string[] } | null>(scope, null);
  const { words, picked } = draft ?? { words: "", picked: [] };
  const pick = (items: string[]) => write({ words, picked: items });
  const [confirm, ask] = useState<string>();
  const [dismissed, dismiss] = useState("");
  const gate = useHelpGate();
  const risk = urgency(words);
  const warning = risk === "maybe" ? gate.read(words) : null;
  const reason = boundary(words);
  const check = (s: string) => {
    write(!s && !picked.length ? null : { words: s, picked });
    dismiss("");
    gate.reset();
    if (urgency(s) === "clear") stop(fixedHelp);
  };
  function submit(items: string[]) {
    if (risk === "clear") return stop(fixedHelp);
    // Keep a limited answer private. It must never become coaching or a saved suggestion.
    if (reason && dismissed !== words) return;
    if ((!reason || scope.startsWith("question:")) && (items.includes(words.trim()) || !words.trim()))
      write(null);
    if (reason) send(items.filter((item) => item !== words.trim()), items);
    else send(items);
  }
  const voice = useVoice(check);
  const { enabled, canSpeak, say } = voice;
  const [auto, enable] = useState(read);
  useEffect(() => {
    if (!risk && enabled && canSpeak && auto) {
      void say(prompt, words);
      enable(false);
    }
  }, [risk, enabled, canSpeak, auto, prompt, words, say]);
  const multi = q && q.limit > 1;
  function choose(x: string) {
    const reason = boundary(x);
    if (reason) return stop(reason);
    if (!multi) return submit([x]);
    if (picked.includes(x)) return pick(picked.filter((y) => y !== x));
    if (
      picked.length &&
      (/^(nothing|none|nowhere)$/i.test(x) ||
        picked.some((y) => /^(nothing|none|nowhere)$/i.test(y)))
    )
      return ask(x);
    if (picked.length < q.limit) pick([...picked, x]);
  }
  const typed = words.trim();
  const full = !!multi && picked.length === q.limit;
  const invalid = words.length > 300 || /[<>\p{C}]/u.test(words);
  return (
    <HelpFirst className="practiceStack">
      <h3 dir="auto">{prompt}</h3>
      {canSpeak && (
        <Button
          onClick={() => {
            if (!enabled) {
              enable(true);
              voice.toggle();
            } else if (voice.speaking) voice.stop();
            else void say(prompt, words);
          }}
        >
          {voice.speaking ? "Stop reading" : "Read aloud"}
        </Button>
      )}
      {confirm ? (
        <>
          <p>These choices differ. Use just “{confirm}”?</p>
          <Button
            onClick={() => {
              pick([confirm]);
              ask(undefined);
            }}
          >
            Use my latest choice
          </Button>
          <Button onClick={() => ask(undefined)}>Keep my earlier choice</Button>
        </>
      ) : (
        <>
          {q?.options.map((x) => (
            <Button
              key={x}
              aria-pressed={multi ? picked.includes(x) : undefined}
              onClick={() => choose(x)}
            >
              {picked.includes(x) ? "✓ " : ""}
              {x}
            </Button>
          ))}
          {full && <p>To change one, tap it again first.</p>}
          <form
            className="practiceStack"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              if (!invalid && !(full && typed)) submit([...picked, ...(typed ? [typed] : [])]);
            }}
          >
            <Area
              name="goal"
              label={q?.id === 6 ? "Topic to leave out" : q ? "My own words" : "My answer"}
              rows={2}
              value={words}
              onChange={(e) => check(e.target.value)}
              spellCheck={false}
            />
            {risk === "clear" && <Help typing />}
            {warning && (
              <Help hint={warning.hint} close={() => {
                gate.close(warning);
                dismiss(words);
              }} />
            )}
            {reason && reason !== fixedHelp && dismissed !== words && (
              <Limit text={reason} close={() => dismiss(words)} />
            )}
            {q && scope.startsWith("question:") && reason && reason !== fixedHelp && (
              <p>I won’t suggest saving these words at the end.</p>
            )}
            {voice.canTalk && (
              <>
                <p>Voice may use your browser’s speech service.</p>
                <Button onClick={voice.talk}>
                  {voice.listening ? "Stop listening" : "Use voice"}
                </Button>
              </>
            )}
            {voice.error && <p role="alert">Voice is unavailable. You can type instead.</p>}
            {invalid ? (
              <p role="alert">Use one plain line up to 300 characters.</p>
            ) : full && typed ? (
              <p>Remove one choice to add your words.</p>
            ) : risk === "maybe" ? (
              <Button className="primary" disabled={!!warning} onClick={() => submit(picked)}>
                Continue
              </Button>
            ) : (
              <Button type="submit" className="primary"
                disabled={!!reason && dismissed !== words}
                disabledReason="Press Close above to continue."
              >
                {typed || picked.length ? "Continue" : "Skip"}
              </Button>
            )}
          </form>
          <div className="line">
            {!!(typed || picked.length) && <Button onClick={() => submit([])}>Skip</Button>}
            <Button onClick={() => submit([])}>Not sure</Button>
            <Button onClick={() => submit([])}>It depends</Button>
          </div>
        </>
      )}
    </HelpFirst>
  );
}
export function Editor({
  line,
  skills,
  change,
  finish,
}: {
  line: Line;
  skills: Skill[];
  change: (l: Line) => void;
  finish: () => void;
}) {
  const [dismissed, dismiss] = useState<Line>();
  function notice(value: string) {
    const reason = boundary(value);
    if (reason === fixedHelp) return <Help typing />;
    return reason && dismissed !== line
      ? <Limit text={reason} close={() => dismiss(line)} />
      : null;
  }
  function field(key: "text" | "when" | "never", label: string) {
    return (
      <>
        <Field
          label={label}
          value={line[key]}
          autoComplete="off"
          onChange={(e) => change({ ...line, [key]: e.target.value })}
        />
        {notice(line[key])}
      </>
    );
  }
  return (
    <div className="practiceStack">
      {field("text", line.kind === "Skill" ? "Name or support line" : "My words")}
      {line.kind === "Skill" && (
        <>
          <Select
            label="Based on"
            items={Object.fromEntries(skills.map((s) => [s.id, s.name]))}
            value={line.skill}
            onChange={(e) => change({ ...line, skill: e.target.value })}
          />
          {field("when", "Use it when")}
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <Field
                label={"Do " + (i + 1) + " (optional)"}
                autoComplete="off"
                value={line.steps[i] ?? ""}
                onChange={(e) =>
                  change({
                    ...line,
                    steps: [0, 1, 2].map((j) => (i === j ? e.target.value : (line.steps[j] ?? ""))),
                  })
                }
              />
              {notice(line.steps[i] ?? "")}
            </div>
          ))}
          {field("never", "Never do this")}
        </>
      )}
      <Button className="primary" onClick={finish}>
        Check this line
      </Button>
    </div>
  );
}
export function PrivateReport({
  review,
  stop,
}: {
  review: (lines: Proposal[]) => void;
  stop: Stop;
}) {
  const [own, confirm] = useState(false);
  const [busy, lock] = useState(false);
  const [message, say] = useState("");
  async function read(files: File[]) {
    const file = files[0];
    if (!own || busy) return;
    if (files.length !== 1 || !file.size || file.size > 64000 || !/\.(txt|md)$/i.test(file.name))
      return say("Choose one text file up to 64 KB.");
    lock(true);
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const result = localReader.read(text, new Date());
      if (result.stop) return stop(result.stop);
      if (!result.items.length || text.includes("\0"))
        return say("I couldn’t find clear support ideas. You can try the questions.");
      review(result.items);
    } catch {
      say("I couldn’t read this file. Try UTF-8 plain text.");
    } finally {
      lock(false);
    }
  }
  return (
    <div className="practiceStack">
      <p>
        I look for support ideas. I leave out names, numbers and labels. You can remove pages first.
      </p>
      <p>
        Tempo matches topics in your browser. No model or outside provider receives the report. The
        browser releases its copy after reading. Your original stays on your device.
      </p>
      <p>Only lines you approve go to Tempo’s database. Closing drops the other lines.</p>
      {own ? (
        <>
          <p>Choose your report (.txt or .md, up to 64 KB).</p>
          {busy ? (
            <output>Reading on this device…</output>
          ) : (
            <FilePicker label="Choose my report" accept=".txt,.md" disabled={false} choose={read} />
          )}
          {message && <p role="alert">{message}</p>}
        </>
      ) : (
        <Button onClick={() => confirm(true)}>This is my own report</Button>
      )}
    </div>
  );
}
