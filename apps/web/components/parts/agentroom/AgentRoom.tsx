"use client";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MakeTask } from "../agent-give/Door";
import { AnswerText, Help } from "../../coach-crisis/Help";
import { Button, useFlow } from "../../flow/ui";
import { AgentRequests } from "../agent-yes/Door";
import { concern } from "../../../lib/ai/crisis";
import { readRoom, RoomError, stopAll } from "../../../lib/parts/agentroom/client";
import { type Card, type Door, fixedWords, kindWords, settle, type Shown, sorted, sourceWords, type View } from "../../../lib/parts/agentroom/model";
import { agentSetup } from "../../../lib/parts/ways/contract";
import { when } from "../../../lib/updates/words";
import "./agentroom.css";

const crew = process.env.NEXT_PUBLIC_TEMPO_CREW === "1";
const EVERY = 15000;
/** A finger or pointer that was on the list this short ago may be about to press. */
const REST = 1000;
const LONG = 240;

/** `controls` is the present Agents page. It stays as it is, one press away. */
export default function AgentRoom({ controls }: { controls: ReactNode }) {
  const { uid, mock } = useFlow();
  // Practice has no server to ask.
  if (mock) return controls;
  // Someone else on this device starts with an empty page.
  return <Room key={uid} uid={uid} controls={controls} />;
}

function Room({ uid, controls }: { uid: string; controls: ReactNode }) {
  const [managing, manage] = useState(false);
  const [stopping, setStopping] = useState(false);
  const { cal } = useFlow();
  // The card above this page can lead to a job in here.
  useEffect(() => {
    const open = () => manage(true);
    window.addEventListener("tempo:agent-controls", open);
    return () => window.removeEventListener("tempo:agent-controls", open);
  }, []);
  const [view, setView] = useState<View>();
  const [cards, setCards] = useState<Shown[]>([]);
  const [trouble, setTrouble] = useState<RoomError["code"]>();
  const [offline, setOffline] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const turn = useRef(0);
  const touched = useRef(Number.NEGATIVE_INFINITY);
  const pressed = useRef(false);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((next: View, mine: number) => {
    clearTimeout(later.current);
    if (mine !== turn.current) return;
    const wait = pressed.current ? REST : touched.current + REST - performance.now();
    // The newest answer waits until the list is left alone.
    if (wait > 0) {
      later.current = setTimeout(() => show(next, mine), wait);
      return;
    }
    setView(next);
    setCards((old) => settle(old, next));
    setTrouble(undefined);
  }, []);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      show(await readRoom(uid), mine);
    } catch (error) {
      if (mine !== turn.current) return;
      const code = error instanceof RoomError ? error.code : "unavailable";
      setTrouble(code);
      if (code === "closed") {
        setView(undefined);
        setCards([]);
      }
    }
  }, [uid, show]);
  useEffect(() => {
    const look = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine && document.visibilityState === "visible") void load();
    };
    look();
    const release = () => {
      if (pressed.current) touched.current = performance.now();
      pressed.current = false;
    };
    const timer = setInterval(look, EVERY);
    const page = ["online", "offline"], finger = ["pointerup", "pointercancel"];
    for (const name of page) window.addEventListener(name, look);
    for (const name of finger) window.addEventListener(name, release);
    document.addEventListener("visibilitychange", look);
    return () => {
      turn.current++;
      clearTimeout(later.current);
      clearInterval(timer);
      for (const name of page) window.removeEventListener(name, look);
      for (const name of finger) window.removeEventListener(name, release);
      document.removeEventListener("visibilitychange", look);
    };
  }, [load]);

  const said = (at: number) => when(at, cal);
  const danger = useMemo(
    () => cards.some(({ doing, result }) => [doing, result?.text].some((words) => words && concern(words) === "clear")),
    [cards]
  );
  const asking = cards.filter(({ waits, gone }) => waits && !gone);
  const first = sorted(cards);
  const moved = asking.length > 0 && first.some((card, i) => card !== cards[i]);
  function turnTo(next: boolean) {
    manage(next);
    // The part that was pressed is gone, so the reader starts at the top of what came.
    requestAnimationFrame(() => heading.current?.focus());
  }

  // The same Stop stands above both views, so what it said stays when the view turns.
  const top = (
    <header>
      <h2 id="agentroom-title" ref={heading} tabIndex={-1}>{managing ? "Agent settings and jobs" : "All agents"}</h2>
      <Stop own={!!view?.self} done={load} busy={stopping} lock={setStopping} />
    </header>
  );
  if (managing)
    return (
      <section className="agentroom" aria-labelledby="agentroom-title">
        {top}
        <Button className="agentroom-back" onClick={() => { turnTo(false); void load(); }}>Back to all agents</Button>
        <Controls>{controls}</Controls>
      </section>
    );
  return (
    <section className="agentroom" aria-labelledby="agentroom-title">
      {top}
      {view && !view.self && trouble !== "closed" && <AgentRequests stopping={stopping} />}
      <p className="agentroom-quiet">
        {offline
          ? view ? `You are offline. This list is from ${said(view.at)}.` : "You are offline. Your agents show here once you are back."
          : view ? `As of ${said(view.at)}.` : trouble ? "" : "Looking for your agents…"}
      </p>
      <output>
        {asking.length === 1 ? "1 agent waits for your yes or your answer."
          : asking.length ? `${asking.length} agents wait for your yes or your answer.` : ""}
      </output>
      {moved && <Button onClick={() => setCards(first)}>Show what waits first</Button>}
      {danger && <Help />}
      {!offline && trouble && (
        <div role="alert">
          <p>
            {trouble === "closed" ? "This page is closed for the account that is signed in now. Sign in again to see your agents."
              : view ? `Tempo couldn’t refresh this list. It is from ${said(view.at)}.` : "Tempo couldn’t read your agents."}
          </p>
          <Button onClick={load}>Try again</Button>
        </div>
      )}
      {!!view?.missing.length && (
        <p role="note">
          Tempo couldn’t read {view.missing.map((name) => sourceWords[name]).join(" and ")} just now. What it shows of them can be older.
        </p>
      )}
      {view && !cards.length && !view.missing.length && (
        <p className="agentroom-empty">
          An agent can take a task from you and bring the result back here, and you connect your first one with Connect an agent.
        </p>
      )}
      {cards.length > 0 && (
        <ul
          aria-label="Agents"
          onPointerDown={() => { pressed.current = true; }}
          onPointerMove={() => { touched.current = performance.now(); }}
        >
          {cards.map((card) => (
            <li key={card.key}>
              <AgentCard card={card} said={said} late={card.at !== view?.at} main={card === asking[0]} manage={() => turnTo(true)} />
            </li>
          ))}
        </ul>
      )}
      {view?.more && <p className="agentroom-quiet">These are your newest 50 connected agents. Connect an agent has the others.</p>}
      {!view?.self && (
        <footer>
          <a href={agentSetup} className="agentroom-link">Connect an agent</a>
          <Button onClick={() => turnTo(true)}>Agent settings and jobs</Button>
        </footer>
      )}
    </section>
  );
}

/**
 * The present Agents page as it is. Its Stop for everything is the one above it, so that one is not drawn twice.
 * The buttons that end a single job or repeat come with one more press (agentroom.css says which they are).
 */
function Controls({ children }: { children: ReactNode }) {
  const [single, show] = useState(false);
  return (
    <>
      {crew && (
        <Button aria-pressed={single} onClick={() => show(!single)}>End only one job or repeat</Button>
      )}
      <div className="agentroom-controls" data-single={single || undefined}>{children}</div>
    </>
  );
}

/** Always one: the Stop all of the Agents page. An agent account has the Stop beside each job instead. */
function Stop({ own, done, busy, lock }: {
  own: boolean; done: () => Promise<void>; busy: boolean; lock: (busy: boolean) => void;
}) {
  const { go } = useFlow();
  const [told, tell] = useState("");
  if (own) return <Button data-stop="" onClick={() => go("jobs")}>Stop a job in Jobs</Button>;
  async function stop() {
    lock(true);
    tell("");
    try {
      tell(`${await stopAll()} A program on another computer may still be busy.`);
    } catch {
      tell("Tempo couldn’t confirm the stop. Press it again.");
    } finally {
      lock(false);
      void done();
    }
  }
  return (
    <div className="agentroom-stop">
      <Button data-stop="" aria-disabled={busy} onClick={() => { if (!busy) void stop(); }}>{crew ? "Stop all jobs and repeats" : "Stop all"}</Button>
      <output>{busy ? "Stopping…" : told}</output>
    </div>
  );
}

const stateWords: Record<Card["state"], string> = {
  working: "Working",
  asks: "Waiting for you",
  given: "Has work that has not started",
  // Tempo only knows the work that went through Tempo.
  resting: "No work from Tempo at the moment",
  unknown: "Tempo doesn’t know",
};
function linkWords({ link, seen, source, kind }: Card, said: (at: number) => string) {
  const last = seen ? `last ${source === "tools" ? "result" : "seen"} ${said(seen)}` : "";
  const after = last && `, ${last}`;
  switch (link) {
    case "builtin": return "Always there, part of Tempo";
    case "connected": return `Connected, ${last || (source === "tools" ? "no result yet" : "Tempo doesn’t know when it was last seen")}`;
    case "never": return kind === "called" && source === "tempo" ? "Not known, it has not answered yet"
      : source === "tools" ? "Not connected" : "Not connected yet, never seen";
    case "ended": return `Not connected any more${after}`;
    case "broken": return `Not connected, it needs you to sign in again${after}`;
    default: return `Tempo doesn’t know${after}`;
  }
}
const places: Record<Door["to"], string> = {
  jobs: "Jobs", room: "the room", tasks: "the task", connect: "Connect an agent",
  controls: "Agent settings and jobs", integrations: "Integrations",
};

function AgentCard({ card, said, late, main, manage }: {
  card: Shown; said: (at: number) => string; late: boolean; /** The one strong button of the page. */ main: boolean; manage: () => void;
}) {
  const { name, place, kind, state, doing, since, result, resultKnown, waits, ask, door, note, gone } = card;
  const { go } = useFlow();
  const who = place ? `${name}, ${place}` : name;
  function way(to: Door, words: string, strong = false) {
    const label = `${words}, ${who}`;
    if (to.to === "connect") return <a href={agentSetup} className="agentroom-link" data-main={strong || undefined} aria-label={label}>{words}</a>;
    return (
      <Button className={strong ? "primary" : undefined} aria-label={label}
        onClick={() => to.to === "controls" ? manage() : go(to.to, "id" in to && to.id ? to.id : undefined)}>
        {words}
      </Button>
    );
  }
  const same = (a: Door, b: Door) => JSON.stringify(a) === JSON.stringify(b);
  return (
    <article aria-label={who} data-state={gone ? "gone" : state}>
      <h3><bdi>{name}</bdi></h3>
      <p className="agentroom-quiet">{kindWords[kind]}{place && <> · <bdi>{place}</bdi></>}</p>
      {gone ? <p>Tempo no longer lists this agent.</p> : (
        <>
          <dl>
            <div><dt>Connection</dt><dd>{linkWords(card, said)}</dd></div>
            <div>
              <dt>Now</dt>
              <dd>
                <span className="agentroom-state">{kind === "own" && state === "resting" ? "Nothing at the moment" : stateWords[state]}</span>
                {state !== "unknown" && since !== null && ` since ${said(since)}`}
                {state !== "unknown" && state !== "resting" && since === null && ". Tempo doesn’t know since when."}
                {doing && <Words text={doing} />}
              </dd>
            </div>
            <div>
              <dt>Last result</dt>
              <dd>
                {result ? <>{result.at ? said(result.at) : "Tempo doesn’t know when"}<Words text={result.text} /></>
                  : resultKnown ? "None yet" : "Tempo doesn’t know"}
              </dd>
            </div>
          </dl>
          {note && <p>{note}</p>}
          {waits > 0 && <p className="agentroom-asks">{waits === 1 ? "Something waits" : `${waits} things wait`} for your yes or your answer.</p>}
          {late && <p className="agentroom-quiet">This card is from {said(card.at)}.</p>}
          <div className="agentroom-ways">
            {ask && way(ask, `Answer in ${places[ask.to]}`, main)}
            {result && !(ask && same(ask, result.door)) && way(result.door, `See the result in ${places[result.door.to]}`)}
            {!ask && !result && way(door, `Open ${places[door.to]}`)}
          </div>
          {result && <MakeTask origin="agents" thread="result" id={card.key.replace(/[^\w:-]/g, "-").slice(0, 160)} text={result.text} folded />}
        </>
      )}
    </article>
  );
}

/** An agent's words are only shown: no address in them can be pressed. Tempo's own fixed help stays whole. */
function Words({ text }: { text: string }) {
  if (fixedWords(text)) return <p dir="auto" className="agentroom-words"><AnswerText text={text} /></p>;
  const letters = Array.from(text);
  if (letters.length <= LONG) return <p dir="auto" className="agentroom-words">{text}</p>;
  return (
    <details>
      <summary><span dir="auto" className="agentroom-words">{letters.slice(0, LONG).join("").trimEnd()}…</span> <b>Read all</b></summary>
      <p dir="auto" className="agentroom-words">{text}</p>
    </details>
  );
}
