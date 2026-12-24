import { useCallback, useEffect, useRef, useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { AgentNow, Update, UpdateSettings } from "@/lib/updates/types";
import { everyWords, since, stateWords, when } from "@/lib/updates/words";
import { Button, Empty, Select, useFlow } from "./ui";

type Now = { agents: AgentNow[]; updates: Update[]; settings: UpdateSettings };
const PAGE = 10;

/** Who is doing what, how often they say so, and what they said. */
export function AgentMap() {
  const { uid, mock } = useFlow();
  if (mock) return <Empty>Agents do not work in practice.</Empty>;
  return <Agents key={uid} />;
}

function Agents() {
  const { run } = useFlow();
  const [now, setNow] = useState<Now>();
  const [older, setOlder] = useState<Update[]>([]);
  const [more, setMore] = useState(false);
  const [lost, setLost] = useState(false);
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const [{ agents }, { updates }, { settings }] = await Promise.all([
        callFlow<{ agents: AgentNow[] }>("updates", "map"),
        callFlow<{ updates: Update[] }>("updates", "list", { limit: PAGE }),
        callFlow<{ settings: UpdateSettings }>("updates", "settings"),
      ]);
      if (mine !== turn.current) return;
      setNow({ agents, updates, settings });
      // New updates push the page down, so the older ones are asked for again.
      setOlder([]);
      setMore(updates.length === PAGE);
      setLost(false);
    } catch {
      if (mine === turn.current) setLost(true);
    }
  }, []);
  const reading = older.length > 0;
  useEffect(() => {
    void load();
    return () => {
      turn.current++;
    };
  }, [load]);
  useEffect(() => {
    // Someone who reads older updates keeps their place.
    if (reading) return;
    const look = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = setInterval(look, 30_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [load, reading]);

  async function choose(everyMinutes: number) {
    turn.current++;
    try {
      await callFlow("updates", "settings", {
        change: { everyMinutes },
        version: now?.settings.version,
      });
    } finally {
      // Also after "stale": then the screen shows the newer choice.
      await load();
    }
  }
  async function showOlder() {
    const mine = turn.current;
    const before = (older.at(-1) ?? now?.updates.at(-1))?.id;
    const { updates } = await callFlow<{ updates: Update[] }>("updates", "list", {
      before,
      limit: PAGE,
    });
    if (mine !== turn.current) return;
    setOlder((items) => [...items, ...updates]);
    setMore(updates.length === PAGE);
  }

  return (
    <>
      {lost && (
        <section>
          <p role="alert">I couldn’t refresh this page.</p>
          <Button onClick={() => void load()}>Try again</Button>
        </section>
      )}
      <section className="updates-now" aria-busy={!now && !lost}>
        {!now && !lost && <Empty>Looking for who is working…</Empty>}
        {/* Hidden until the answer is here, so it is never said too early. */}
        <div hidden={now?.agents.length !== 0}>
          <Empty>No agents are working, and the next one shows up here when it starts.</Empty>
        </div>
        {now && now.agents.length > 0 && <AgentRows agents={now.agents} />}
      </section>
      {now && (
        <section className="updates-every">
          <Select
            label="How often should they tell you how it is going?"
            items={everyWords}
            value={String(now.settings.everyMinutes)}
            onChange={(event) => {
              const every = Number(event.target.value);
              run(() => choose(every));
            }}
          />
          <p className="quiet">
            You always hear when they start, when they need your yes and when they are done. It all
            stays on this page.
          </p>
        </section>
      )}
      {now && now.updates.length > 0 && (
        <section className="updates-said">
          <h2>What they said</h2>
          <Said updates={[...now.updates, ...older]} />
          {more && <Button onClick={() => run(showOlder)}>Show older</Button>}
        </section>
      )}
    </>
  );
}

/** One row for each agent. A tap opens its job or its room. */
export function AgentRows({ agents }: { agents: AgentNow[] }) {
  const { go, cal } = useFlow();
  return (
    <ul>
      {agents.map((agent) => {
        const { who, state, doing, last } = agent;
        const time = since(agent, (ms) => when(ms, cal));
        return (
          <li key={`${who.kind}:${who.id}:${who.handle}`}>
            <Button
              className="updates-row"
              data-state={state}
              onClick={() => (who.kind === "job" ? go("jobs") : go("room", who.id))}
            >
              <span className="updates-head">
                <strong>
                  <bdi>{who.name}</bdi>
                </strong>
                <span className="updates-state">{stateWords[state]}</span>
              </span>
              {doing && (
                <span className="updates-doing" dir="auto">
                  {doing}
                </span>
              )}
              {last && <span dir="auto">{last.body}</span>}
              <span className="updates-open">
                {time && <span>{time}</span>}
                <span>{who.kind === "job" ? "Open jobs" : "Open the room"}</span>
              </span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function Said({ updates }: { updates: Update[] }) {
  const { cal } = useFlow();
  return (
    <ul>
      {updates.map(({ id, at, body }) => (
        <li key={id}>
          <time dateTime={new Date(at).toISOString()}>{when(at, cal)}</time>
          <p dir="auto">{body}</p>
        </li>
      ))}
    </ul>
  );
}
