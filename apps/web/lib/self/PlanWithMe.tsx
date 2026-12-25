// "Plan my day with me" on Today. The answer is the normal day cards below it, and nothing is saved before Accept.
import { useContext, useEffect, useRef, useState } from "react";
import { crisis } from "@/components/flow/Coach";
import { Drafts } from "@/components/flow/Pages";
import { Area, Button, To, useFlow } from "@/components/flow/ui";
import { reason } from "../insforge/flow/contract";
import { Safe } from "@/components/today/Safe";
import { callSelf, readUsed, type Used } from "./client";
import { keepMorning, readMorning } from "./draft";

type Answer = { proposals?: unknown[]; waiting?: boolean; full?: boolean; cut?: boolean };
export const NO_PLAN = "I couldn’t plan with you just now. Nothing changed. “Suggest my day” below still works.";

/** One small line with what the plan used. Each one opens right here. */
export function UsedLine({ used }: { used: Used }) {
  const [opened, open] = useState("");
  const [body, setBody] = useState("");
  // An answer without these lists says nothing here. It never takes Today with it.
  const all = [...(used.memories ?? []).map((m) => ({ ...m, kind: "memory" })), ...(used.skills ?? []).map((s) => ({ ...s, kind: "skill" }))];
  const shown = all.find((one) => one.id === opened);
  const skill = shown?.kind === "skill" ? shown.id : "";
  useEffect(() => {
    if (!skill) return;
    let live = true;
    setBody("Loading…");
    callSelf<{ body: string }>("skill", { id: skill }).then(
      (out) => live && setBody(typeof out.body === "string" ? out.body : "Couldn’t open this skill. Try again."),
      () => live && setBody("Couldn’t open this skill. Try again.")
    );
    return () => {
      live = false;
    };
  }, [skill]);
  if (!all.length) return null;
  return (
    <div className="self-used">
      <small>This plan used:</small>{" "}
      {all.map((one) => (
        <Button
          key={one.id}
          className="link"
          aria-expanded={opened === one.id}
          aria-label={`${one.kind === "skill" ? "Skill" : "Memory"}: ${one.text}`}
          onClick={() => open(opened === one.id ? "" : one.id)}
        >
          <bdi>{one.text.length > 24 ? `${one.text.slice(0, 23).trimEnd()}…` : one.text}</bdi>
        </Button>
      ))}
      {shown && (
        <div className="self-opened">
          <small>{shown.kind === "skill" ? `Skill: ${shown.text}` : "Memory"}</small>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long text scrolls, so the keyboard must reach it */}
          <p className="self-text" dir="auto" tabIndex={0}>
            {shown.kind === "skill" ? body : shown.text}
          </p>
          {shown.kind === "memory" && <To screen="memory">Correct it in Memory</To>}
        </div>
      )}
    </div>
  );
}

/** `cards`: the day as the server gave it, together with its cards. A new one each time they are read. */
export function PlanWithMe({ day, cards }: { day: string; cards?: { plan: { date: string } } }) {
  const { rows, run } = useFlow();
  const drafts = useContext(Drafts);
  const [text, setText] = useState(() => readMorning(drafts));
  // Words that wait here are shown, so nobody thinks they are gone.
  const [opened, open] = useState(text !== "");
  const write = (next: string) => {
    setText(next);
    keepMorning(drafts, next);
  };
  const [busy, setBusy] = useState(false);
  const [note, say] = useState("");
  const [used, setUsed] = useState<Used & { of: unknown }>();
  // The new cards come with a reload, and that flashes "Saved". It would be wrong here, so self.css hides it once.
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => setFresh(false), 3000);
    return () => clearTimeout(timer);
  }, [fresh]);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  // Every write loads the Workspace again, and then the cards. What the plan used belongs to the cards that are read now:
  // before that, and until its own answer is there, nothing is named.
  const [read, setRead] = useState<{ cards: typeof cards; rows: unknown }>();
  const latest = useRef(rows.tasks);
  latest.current = rows.tasks;
  useEffect(() => setRead({ cards, rows: latest.current }), [cards]);
  const now = read && read.cards === cards && read.rows === rows.tasks && cards?.plan.date === day ? read : undefined;
  useEffect(() => {
    if (!now) return;
    let on = true;
    callSelf("plan", { date: now.cards?.plan.date }).then(
      (out) => on && setUsed({ ...readUsed(out), of: now }),
      () => on && setUsed(undefined)
    );
    return () => {
      on = false;
    };
  }, [now]);

  async function plan() {
    setBusy(true);
    say("");
    try {
      const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const out = await callSelf<Answer>("plan_day", { date: day, browserZone, text });
      // The plan is made, so its words are done, also when this part is not on the screen any more.
      if (!live.current) return void (!out.waiting && !out.full && keepMorning(drafts, ""));
      if (out.waiting) return say("Some cards still wait for your yes or no. Decide on those first, then ask again.");
      if (out.full) return say("There’s no free time left today. You can move a block to make space.");
      open(false);
      write("");
      say(`Here is a plan for today. Nothing is saved until you accept a card.${out.cut ? " I left out a part of your text, because it repeats something you changed or forgot." : ""}`);
      setFresh(true);
      run(async () => {});
    } catch (error) {
      if (!live.current) return;
      if (["session", "approval", "forbidden"].includes(reason(error))) run(async () => { throw error; });
      else say(NO_PLAN);
    } finally {
      if (live.current) setBusy(false);
    }
  }
  return (
    <section className="self-plan" aria-busy={busy} data-fresh={fresh || undefined}>
      {!opened ? (
        <Button onClick={() => open(true)}>Plan my day with me</Button>
      ) : crisis(text) ? (
        <div role="alert">
          <h2>Help is available</h2>
          <p>
            If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust. In Israel, call 101 for an emergency or 1201 for emotional support.
          </p>
          <Button onClick={() => write("")}>Clear text</Button>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void plan();
          }}
        >
          <Area
            label="What is on your mind? (optional)"
            name="morning"
            rows={4}
            maxLength={4000}
            value={text}
            readOnly={busy}
            onChange={(e) => write(e.target.value)}
          />
          <div className="line">
            <Button className="primary" type="submit" disabled={busy}>
              {busy ? "Planning…" : "Make a plan"}
            </Button>
            <Button disabled={busy} onClick={() => open(false)}>Close</Button>
          </div>
        </form>
      )}
      {note && <output>{note}</output>}
      {used && used.of === now && <Safe what="what the plan used"><UsedLine used={used} /></Safe>}
    </section>
  );
}
