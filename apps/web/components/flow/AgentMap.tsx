import { AgentControl } from "./AgentControl";
import { AgentRequests } from "../parts/agent-yes/Door";
import { useCallback, useEffect, useRef, useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { AgentNow, Update, UpdateSettings, Who } from "@/lib/updates/types";
import { everyWords, since, stateWords, when } from "@/lib/updates/words";
import { Button, Empty, Loading, Problem, Select, useFlow } from "./ui";

type Now = { agents: AgentNow[]; updates: Update[]; more: boolean; settings: UpdateSettings };
const PAGE = 10;

/** The newest page on top of what is already on the screen, so someone who reads older updates keeps them. */
export function together(fresh: Update[], shown: Update[], more: boolean, page = PAGE) {
  const ids = new Set(fresh.map(({ id }) => id));
  // No update in common: there may be some in between. Then start again from the newest.
  if (!shown.some(({ id }) => ids.has(id))) return { updates: fresh, more: fresh.length === page };
  return { updates: [...fresh, ...shown.filter(({ id }) => !ids.has(id))], more };
}

/** Everything that is active, and the newest resting ones. The server sends them in this order. */
export function listed(agents: AgentNow[], resting: number) {
  const active = agents.filter(({ state }) => state !== "resting").length;
  return { agents: agents.slice(0, active + resting), more: agents.length > active + resting };
}

/** The screen a row opens, and which job or room on it. */
export const opens = ({ kind, id }: Who) => [kind === "job" ? "jobs" : "room", id] as const;

/** Who is doing what, how often they say so, and what they said. */
export function AgentMap() {
  const { uid, mock } = useFlow();
  if (mock) return <Empty>Agents do not work in practice.</Empty>;
  return <Agents key={uid} />;
}

const UNSURE = "Not everything is confirmed as stopped. Something may still be running. Press the button again.";
const collaboration = process.env.NEXT_PUBLIC_TEMPO_CREW === "1";

function Agents() {
  const { run, go } = useFlow();
  const [now, setNow] = useState<Now>();
  const [lost, setLost] = useState(false);
  const [resting, setResting] = useState(PAGE);
  const [said, setSaid] = useState("");
  const [stopping, setStopping] = useState(false);
  // At once, not with the next drawing: two fast taps are one stop.
  const stoppingUntil = useRef(0);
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
      setNow((old) => ({
        agents,
        settings,
        ...together(updates, old?.updates ?? [], old?.more ?? false),
      }));
      setLost(false);
    } catch {
      if (mine === turn.current) setLost(true);
    }
  }, []);
  useEffect(() => {
    void load();
    const look = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = setInterval(look, 30_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      turn.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [load]);

  // Not through `run`: that drops a tap while another save is on its way, or when the page could not load.
  async function stopAll(refresh?: (confirmed: boolean) => Promise<void>) {
    // The second tap of a double tap can also land after the answer. It must not replace the count.
    if (performance.now() < stoppingUntil.current) return;
    stoppingUntil.current = Infinity;
    turn.current++;
    setStopping(true);
    setSaid("Stopping…");
    try {
      const { message } = await callFlow<{ message?: string }>("jobs", "stopAll");
      stoppingUntil.current = performance.now() + 400;
      setSaid(message ?? "Stopped.");
    } catch {
      stoppingUntil.current = 0;
      setSaid(UNSURE);
    } finally {
      setStopping(false);
      await Promise.all([load(), refresh?.(stoppingUntil.current !== 0)]);
    }
  }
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
    const before = now?.updates.at(-1)?.id;
    const { updates } = await callFlow<{ updates: Update[] }>("updates", "list", {
      before,
      limit: PAGE,
    });
    // They belong under the update that was last when they were asked for.
    setNow((old) =>
      old && old.updates.at(-1)?.id === before
        ? { ...old, updates: [...old.updates, ...updates], more: updates.length === PAGE }
        : old
    );
  }

  // The one Stop all of this page. It does not wait for a list, because a list may not load.
  const stop = (refresh?: (confirmed: boolean) => Promise<void>) => (
    <div className="stack agents-stop">
      <Button className="self-start" aria-disabled={stopping} onClick={() => void stopAll(refresh)}>
        {collaboration ? "Stop all jobs and repeats" : "Stop all"}
      </Button>
      <output>{said}</output>
      {process.env.NEXT_PUBLIC_TEMPO_PART_AGENTROOM !== "1" && <AgentRequests stopping={stopping} />}
    </div>
  );
  const rows = listed(now?.agents ?? [], resting);
  return (
    <>
      {collaboration ? <AgentControl stop={stop} /> : stop()}
      {lost && (
        <Problem action={{ label: "Try again", onClick: load }}>I couldn’t refresh this page.</Problem>
      )}
      <div className="updates-layout">
        <section className="updates-now" aria-busy={!now && !lost}>
          {!now && !lost && <Loading retry={load}>Looking for who is working…</Loading>}
          {/* Hidden until the answer is here, so it is never said too early. */}
          <div hidden={now?.agents.length !== 0}>
            <Empty>No agents are working, and you can start a job here.</Empty>
          </div>
          {now?.agents.length === 0 && (
            <Button className={collaboration ? "" : "primary"} onClick={() => go("jobs")}>
              Open jobs
            </Button>
          )}
          {rows.agents.length > 0 && <AgentRows agents={rows.agents} />}
          {rows.more && (
            <Button aria-label="Show older jobs and agents" onClick={() => setResting((n) => n + PAGE)}>
              Show older
            </Button>
          )}
        </section>
        <div className="stack">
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
                You always hear when agents start, need your yes or finish. For a team,
                requests and results also come to Notifications.
              </p>
            </section>
          )}
          {now && now.updates.length > 0 && (
            <section className="updates-said">
              <h2>What they said</h2>
              <Said updates={now.updates} />
              {now.more && <Button onClick={() => run(showOlder)}>Show older</Button>}
            </section>
          )}
        </div>
      </div>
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
              className="updates-row quiet-button"
              data-state={state}
              onClick={() => go(...opens(who))}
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
