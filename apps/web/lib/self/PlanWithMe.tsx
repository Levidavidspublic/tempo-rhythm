// "Plan my day with me" on Today. The answer is the normal day cards below it, and nothing is saved before Accept.
import { useContext, useEffect, useRef, useState } from "react";
import { AnswerText, Help, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { medicineWords } from "../ai/dose";
import { Drafts } from "@/components/flow/Pages";
import { refreshDay } from "@/components/flow/Plan";
import { TooLong } from "@/components/flow/TooLong";
import { Area, Button, useFlow } from "@/components/flow/ui";
import { reason } from "../insforge/flow/contract";
import { callSelf } from "./client";
import { type Morning, useMorning } from "./morning";

type Answer = { answeredBy?: string; proposals?: ({ id?: unknown } | null)[]; full?: boolean; cut?: boolean; own?: unknown };
export const EMPTY = "No plan came back. You can change the words or try again.";
export const NO_PLAN = "I couldn’t plan with you just now. “Suggest my day” below still works.";

/** What is true now: a sentence about cards is only there while such a card is. */
function noteOf(answer: Morning["answer"], day: string, cards: { id: string }[]) {
  if (answer?.day !== day) return "";
  switch (answer.is) {
    case "plan":
      return cards.some(({ id }) => answer.ids?.includes(id))
        ? `Here is a plan for today. Nothing is saved until you accept a card.${answer.cut ? " I left out a part of your text, because it repeats something you changed or forgot." : ""}`
        : "";
    case "waiting":
      return cards.length ? "Some cards still wait for your yes or no. Decide on those first, then ask again." : "";
    case "own":
      return answer.own ?? "";
    case "full":
      return "There’s no free time left today. You can move a block to make space.";
    case "lost":
      return NO_PLAN;
    default:
      return EMPTY;
  }
}

const MAX_TEXT = 4000;

/** `cards`: the ones on the screen now that wait for a yes. */
export function PlanWithMe({ day, cards }: { day: string; cards: { id: string }[] }) {
  const { uid, cal, run } = useFlow();
  const { morning, read: here, change } = useMorning(useContext(Drafts));
  const { text, opened, asking } = morning;
  const note = noteOf(morning.answer, day, cards);
  const gate = useHelpGate();
  const field = useRef<HTMLTextAreaElement>(null);
  const [closed, close] = useState(false);
  const worried = gate.read(text);
  const write = (next: string) => {
    gate.reset();
    close(false);
    change({ text: next });
  };
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      // Words that wait are shown when the form comes back. Without words it is closed.
      const { text } = here();
      change({ answer: undefined, opened: text.trim() !== "" });
    };
  }, [here, change]);

  async function plan() {
    if (here().asking) return;
    if (worried) return close(false);
    if (text.length > MAX_TEXT) return;
    setBusy(true);
    change({ asking: true, answer: undefined });
    try {
      const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      let out: Answer | null = null;
      let lost = false;
      try {
        out = await callSelf<Answer | null>("plan_day", { date: day, browserZone, text });
      } catch (error) {
        if (["session", "approval", "forbidden"].includes(reason(error))) {
          if (live.current) run(async () => { throw error; });
          return;
        }
        lost = true;
      }
      // Tempo answers this itself. No model was asked, or it said that it should not answer.
      if (typeof out?.own === "string" && out.own) return change({ answer: { day, question: text, is: "own", own: out.own } });
      // What the answer says counts only with the cards that are really there. A lost one can have made them too.
      const cards = await refreshDay(uid, day, cal.timeZone).catch(() => []);
      const made = Array.isArray(out?.proposals) ? out.proposals : undefined;
      const ids = cards.map((card) => card.id);
      const all = made?.flatMap((one) => (typeof one?.id === "string" && ids.includes(one.id) ? [one.id] : [])) ?? [];
      if (made?.length && all.length === made.length)
        change({
          answer: { day, question: text, is: "plan", ids: all, cut: out?.cut, answeredBy: out?.answeredBy },
          // Other words that stand there by now were not sent, so they stay.
          ...(here().text === text ? { text: "", opened: false } : {}),
        });
      // Only an answer that says "none" is sure that these cards are older.
      else change({ answer: { day, question: text, is: ids.length && made?.length !== 0 ? "waiting" : out?.full === true ? "full" : lost ? "lost" : "empty" } });
    } finally {
      change({ asking: false });
      if (live.current) setBusy(false);
    }
  }
  return (
    <section className="self-plan" aria-busy={busy}>
      {!opened ? (
        <div>
          <p>Ask Coach to suggest a plan from your tasks and thoughts.</p>
          <Button onClick={() => change({ opened: true })}>Plan my day with me</Button>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void plan();
          }}
        >
          <Area
            ref={field}
            label="What is on your mind? (optional)"
            name="morning"
            rows={4}
            aria-describedby={text.length > MAX_TEXT ? "plan-text-long" : undefined}
            value={text}
            readOnly={busy}
            onChange={(e) => write(e.target.value)}
          />
          {worried && (
            <Help
              folded={closed}
              line={worried.line} hint={worried.hint}
              typing
              close={() => {
                gate.close(worried);
                close(true);
                field.current?.focus();
              }}
              clear={() => {
                write("");
                field.current?.focus();
              }}
            />
          )}
          <TooLong text={text} limit={MAX_TEXT} id="plan-text-long" />
          <div className="line">
            <Button className="primary" type="submit" disabled={asking}>
              {asking ? "Planning…" : "Make a plan"}
            </Button>
            <Button disabled={busy} onClick={() => change({ opened: false })}>Close</Button>
          </div>
        </form>
      )}
      {note && <output dir="auto"><AnswerText text={note} /></output>}
      {note && morning.answer?.answeredBy && <output className="answer-label">{morning.answer.answeredBy}</output>}
      {note && <ReplyHelp text={medicineWords(note, morning.answer?.question)} />}
    </section>
  );
}
