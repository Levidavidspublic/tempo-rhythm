"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MakeTask } from "../agent-give/Door";
import { AnswerText, Help } from "../../coach-crisis/Help";
import { Button, useFlow } from "../../flow/ui";
import { MEDICINE_LINES } from "../../../lib/ai/dose";
import { concern } from "../../../lib/ai/crisis";
import { ask, type Command, NextError } from "../../../lib/parts/agent-next/client";
import { arrange, doors, type Item, line, mainWords, name, needsYou, type Saved, says } from "../../../lib/parts/agent-next/model";
import { fixedWords, veil } from "../../../lib/parts/agentroom/model";
import { agentSetup } from "../../../lib/parts/ways/contract";
import "./next.css";

const EVERY = 30000;
const LONG = 240;
/** The list where a person says yes or no to an agent. Without it, every part has its own place for that. */
const yesList = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_YES === "1";

/** One card: the one thing from the agents that comes next. `small`: a small day shows only what needs the person. */
export default function AgentNext({ place, small = false }: { place: "today" | "agents"; small?: boolean }) {
  const { uid, mock, account } = useFlow();
  if (mock || !uid || account?.access?.isAgent) return null;
  // Someone else on this device starts with an empty card.
  return <Next key={uid} uid={uid} place={place} small={small} />;
}

function Next({ uid, place, small }: { uid: string; place: "today" | "agents"; small: boolean }) {
  const [saved, save] = useState<Saved>();
  const [trouble, setTrouble] = useState(false);
  const [busy, lock] = useState(false);
  const [said, say] = useState<{ words: string; undo?: string }>();
  /** The card the person is reading. News never takes it away from under a finger. */
  const [held, hold] = useState<string>();
  const turn = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);

  const send = useCallback(async (command: Command) => {
    const mine = ++turn.current;
    try {
      const next = await ask(uid, command);
      if (mine === turn.current) {
        save({ ...next, items: next.items.map((item) => ({ ...item, about: item.about && veil(item.about), words: item.words && veil(item.words) })) });
        setTrouble(false);
      }
      return true;
    } catch (error) {
      if (mine !== turn.current) return false;
      const code = error instanceof NextError ? error.code : "unavailable";
      if (code === "closed") save(undefined);
      setTrouble(code !== "closed");
      return code === "gone" ? null : false;
    }
  }, [uid]);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void send({ op: "read" });
    };
    look();
    const timer = setInterval(look, EVERY);
    window.addEventListener("online", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      turn.current++;
      clearInterval(timer);
      window.removeEventListener("online", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [send]);

  const shown = useMemo(() => {
    if (!saved) return undefined;
    const first = arrange(saved, small);
    const all = first.card?.type === "one" ? [first.card.item, ...first.more] : [];
    const item = all.find(({ key }) => key === held);
    return item ? { ...first, card: { type: "one" as const, item }, more: all.filter((other) => other !== item) } : first;
  }, [saved, small, held]);
  const top = shown?.card?.type === "one" ? shown.card.item.key : undefined;
  useEffect(() => {
    if (top) hold(top);
  }, [top]);

  async function act(command: Command, words: string, undo?: string) {
    if (busy) return;
    lock(true);
    const done = await send(command);
    lock(false);
    // Answered on another device: read again, and say nothing wrong.
    if (done === null) return void send({ op: "read" });
    if (!done) return;
    hold(undefined);
    say({ words, undo });
    requestAnimationFrame(() => heading.current?.focus());
  }
  function put(key: string) {
    hold(key);
    say(undefined);
    requestAnimationFrame(() => heading.current?.focus());
  }

  const empty = shown && !shown.card;
  if (!saved && !trouble) return null;
  if (place === "today" && empty && !said && !trouble) return null;
  const card = shown?.card;
  const danger = [card?.type === "one" ? [card.item] : [], shown?.more ?? [], (card?.type === "day" ? card : shown?.day)?.lines ?? []].flat()
    .some(({ about, words }) => [about, words].some((text) => text && concern(text) === "clear"));
  const count = shown ? shown.more.length : 0;
  return (
    <section className="agentnext" aria-labelledby="agentnext-title" data-kind={card?.type === "one" ? card.item.kind : card?.type}>
      {danger && <Help />}
      <p className="agentnext-eyebrow">Next from your agents</p>
      {card?.type === "one" ? (
        <One item={card.item} quiet={!!saved?.quiet} busy={busy} act={act} heading={heading} />
      ) : card?.type === "day" ? (
        <>
          <h2 id="agentnext-title" ref={heading} tabIndex={-1}>What your agents did</h2>
          <Lines lines={card.lines} rest={card.rest} />
          <div className="agentnext-ways">
            <Button className="primary" aria-disabled={busy} onClick={() => act({ op: "day", cut: saved?.cut ?? 0 }, "Good. More tomorrow, if there is any.")}>Got it</Button>
            <Button aria-disabled={busy} onClick={() => act({ op: "later", key: "day" }, "It comes back tomorrow morning.", "day")}>Later</Button>
          </div>
        </>
      ) : (
        <h2 id="agentnext-title" ref={heading} tabIndex={-1}>{trouble && !saved ? "Your agents" : "Nothing needs you now"}</h2>
      )}
      {(count > 0 || shown?.day) && (
        <details>
          <summary>{count > 0 ? `and ${count} more` : "and the news from before today"}</summary>
          <ul>
            {shown?.more.map((item) => (
              <li key={item.key}>
                <Button className="link" onClick={() => put(item.key)}>
                  <bdi>{name(item)}</bdi> {says(item)}{item.about && <>: <bdi>{line(item.about, 60)}</bdi></>}
                </Button>
              </li>
            ))}
          </ul>
          {shown?.day && <><h3>From before today</h3><Lines lines={shown.day.lines} rest={shown.day.rest} /></>}
        </details>
      )}
      {!!saved?.later && place === "agents" && (
        <p className="agentnext-quiet">{saved.later === 1 ? "1 thing comes" : `${saved.later} things come`} back in the morning.</p>
      )}
      {trouble && (
        <div className="agentnext-quiet">
          <output>{saved ? "Tempo couldn’t refresh this just now. " : "Tempo couldn’t read your agents just now. "}</output>
          <Button className="link" onClick={() => send({ op: "read" })}>Try again</Button>
        </div>
      )}
      <output>
        {said && <>{said.words} {said.undo && (
          <Button className="link" onClick={() => act({ op: "undo", key: said.undo as string }, "It is back.")}>Undo</Button>
        )}</>}
      </output>
    </section>
  );
}

/** The place can still be loading, or wait behind "Agent settings and jobs". Looks for it for five seconds. */
function reach(place: string, otherwise?: () => void, tries = 25) {
  const found = document.querySelector(place);
  if (found) return found.scrollIntoView({ block: "start" });
  if (place === ".crew") window.dispatchEvent(new Event("tempo:agent-controls"));
  if (tries) setTimeout(reach, 200, place, otherwise, tries - 1);
  else otherwise?.();
}

function One({ item, quiet, busy, act, heading }: {
  item: Item; quiet: boolean; busy: boolean; heading: React.RefObject<HTMLHeadingElement | null>;
  act: (command: Command, words: string, undo?: string) => Promise<void>;
}) {
  const { go } = useFlow();
  const { key, kind, about, words, source, id } = item;
  function open() {
    if (yesList && kind === "yes" && source !== "job") {
      go("agentMap");
      return reach('[aria-label="Agent requests"] h3', own);
    }
    own();
  }
  function own() {
    if (source === "job") return go("jobs", id);
    if (source === "room" || source === "tool") return go("needsYou");
    go("agentMap");
    reach(source === "flow" ? ".tempo-workflows" : ".crew");
  }
  const door = (label: string, strong: boolean) => source === "link"
    ? <a href={`${agentSetup}#${key.slice("link:".length)}`} className="agentnext-link" data-main={strong || undefined}>{label}</a>
    : <Button className={strong ? "primary" : "link"} onClick={open}>{label}</Button>;
  return (
    <>
      <h2 id="agentnext-title" ref={heading} tabIndex={-1}><bdi>{name(item)}</bdi> {says(item)}</h2>
      {about && <p className="agentnext-quiet">About: <bdi><Words text={line(about, 140)} /></bdi></p>}
      {words && <Said text={words} />}
      {needsYou(item) && quiet && <p className="agentnext-quiet">It is late. This can wait until the morning.</p>}
      <div className="agentnext-ways">
        {kind === "question" || kind === "yes" ? door(mainWords[kind], true) : (
          <Button className="primary" aria-disabled={busy} onClick={() => act({ op: "seen", key }, kind === "stuck" ? "It is yours again." : "Done.", key)}>
            {mainWords[kind]}
          </Button>
        )}
        <Button aria-disabled={busy} onClick={() => act({ op: "later", key }, "It comes back tomorrow morning.", key)}>Later</Button>
        {kind !== "question" && kind !== "yes" && door(`See it in ${doors[source]}`, false)}
      </div>
      {(kind === "stuck" || kind === "result") && (
        <MakeTask origin="agents" thread="next" id={key} text={(kind === "stuck" ? about : words) ?? about ?? ""} folded />
      )}
    </>
  );
}

function Lines({ lines, rest }: { lines: Item[]; rest: number }) {
  return (
    <>
      <ul>
        {lines.map((item) => (
          <li key={item.key}><bdi>{name(item)}</bdi> {says(item)}{(item.about ?? item.words) && <>: <bdi>{line(item.about ?? item.words ?? "")}</bdi></>}</li>
        ))}
      </ul>
      {rest > 0 && <p className="agentnext-quiet">{rest} more {rest === 1 ? "is" : "are"} kept with your agents.</p>}
    </>
  );
}

/** Tempo's own fixed help keeps its phone links. Nothing else in an agent's words can be pressed. */
function Words({ text }: { text: string }) {
  if (!fixedWords(text)) return text;
  return <><AnswerText text={text} />{text !== MEDICINE_LINES && text.endsWith(MEDICINE_LINES) && <AnswerText text={MEDICINE_LINES} />}</>;
}
function Said({ text }: { text: string }) {
  const letters = Array.from(text);
  if (letters.length <= LONG) return <p dir="auto" className="agentnext-words"><Words text={text} /></p>;
  return (
    <details>
      <summary><span dir="auto" className="agentnext-words">{letters.slice(0, LONG).join("").trimEnd()}…</span> <b>Read all</b></summary>
      <p dir="auto" className="agentnext-words"><Words text={text} /></p>
    </details>
  );
}
