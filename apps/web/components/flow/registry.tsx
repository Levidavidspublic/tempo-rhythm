import { useEffect, useRef, useMemo, useState, type ReactNode } from "react";
import { NeedsYouScreen } from "@/components/rooms/NeedsYou";
import { RoomsScreen } from "@/components/rooms/RoomList";
import { RoomScreen } from "@/components/rooms/RoomView";
import { Access, AccessLink, AgentAlerts } from "./Access";
import { AgentMap } from "./AgentMap";
import { AiKeys } from "./AiKeys";
import { Calendar } from "./Calendar";
import { Capture } from "./Capture";
import { Chat, Coach } from "./Coach";
import { Explore } from "./Explore";
import { Guide } from "./Guide";
import { Jobs } from "./Jobs";
import { Life } from "./Life";
import { Memories } from "./Memory";
import { Pages } from "./Pages";
import { Personal } from "./Personal";
import { Nags, Notifications } from "./Reach";
import type { Screen } from "./routes";
import { Settings } from "./Settings";
import { Tasks } from "./Tasks";
import { Today } from "./Today";
import { relationships, startingFilters, type StartingFilter } from "./relationships";
import { Help } from "@/components/coach-crisis/Help";
import { aboutMinutes } from "@/lib/ai/coach-stuck";
import { coachGuard, domainStep, routeGuard, type CoachStep } from "./domainCoach";
import { Button, Empty, Select, To, useFlow } from "./ui";
// The wave 3 areas' own styles. The wave 1 ones load from flow.css.
import "./areas/rooms.css";
import "./areas/updates.css";
import "./areas/keys.css";
import "./areas/guide.css";
import "./areas/self.css";

/** The list, one room, or every card that waits for a yes. Practice never calls the server. */
function Rooms() {
  const { screen, id, mock } = useFlow();
  if (mock) return <Empty>Rooms are off in practice.</Empty>;
  if (screen === "needsYou") return <NeedsYouScreen />;
  return screen === "room" ? <RoomScreen key={id} id={id} /> : <RoomsScreen />;
}

/** Which component draws each Workspace screen. Every area owns the files it is sent to. */
export function Content({ screen }: { screen: Screen }): ReactNode {
  switch (screen) {
    case "today":
      return <Today />;
    case "dump":
      return <Capture />;
    case "tasks":
    case "priority":
    case "energy":
    case "checklists":
    case "projects":
    case "project":
    case "board":
      return <Tasks />;
    case "plan":
    case "calendar":
      return <Calendar />;
    case "daily":
    case "weekly":
    case "journal":
    case "notes":
    case "page":
    case "newPage":
    case "templates":
    case "builder":
    case "editor":
    case "sketch":
    case "run":
      return <Pages />;
    case "routines":
    case "routine":
    case "habits":
    case "habit":
    case "goals":
    case "goal":
    case "progress":
    case "tracking":
    case "movement":
    case "breathwork":
      return <Life />;
    case "coach":
      return <Coach />;
    case "chat":
      return <Chat />;
    case "jobs":
      return <Jobs />;
    case "rooms":
    case "room":
    case "needsYou":
      return <Rooms />;
    case "agentMap":
      return <AgentMap />;
    case "aiKeys":
      return <AiKeys />;
    case "guide":
      return <Guide />;
    case "memory":
    case "importMemory":
      return <Memories />;
    case "nags":
      return <Nags />;
    case "notifications":
      return (
        <>
          <AgentAlerts />
          <Notifications />
        </>
      );
    case "approvals":
      return <Access />;
    case "settings":
      return (
        <>
          <AccessLink />
          <Settings />
        </>
      );
    case "history":
      return <Personal />;
    case "search":
      return <RelatedSearch />;
    case "activity":
    case "insights":
    case "marketplace":
    case "plugin":
    case "modules":
    case "preview":
    case "study":
    case "command":
    case "empty":
      return <Explore />;
    case "onboarding":
    case "signIn":
    case "signUp":
    case "verify":
      return <To screen="today" />;
    default:
      return <Settings />;
  }
}

// Knowledge supplies the already filtered Search rows. Build only on request.
function RelatedSearch() {
  const { rows, mock } = useFlow();
  const [expanded, expand] = useState(false);
  const [query, search] = useState("");
  const searchArea = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLElement>(null);
  const urgent = useMemo(() => !!query.trim() && coachGuard(query) === "help", [query]);
  const flag = process.env.NEXT_PUBLIC_DOMAINS;
  if (
    flag === "off" ||
    (flag !== "on" &&
      !mock &&
      (typeof window === "undefined" ||
        !["preview.tempoflow.dev", "test.tempoflow.dev", "localhost", "127.0.0.1"].includes(
          window.location.hostname
        )))
  )
    return <Explore />;
  return (
    <>
      {urgent && <Help typing />}
      <details
        hidden={urgent}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented || !event.currentTarget.open) return;
          event.currentTarget.open = false;
          summary.current?.focus();
        }}
        className="knowledge"
        style={{ fontSize: "max(18px, 1.125rem)", overflowWrap: "anywhere" }}
        onToggle={(event) => expand(event.currentTarget.open)}
      >
        <summary ref={summary} style={{ cursor: "pointer", paddingBlock: 10 }}>
          Explore related tasks and pages
        </summary>
        {expanded && !urgent && (
          <Button
            className="link"
            onClick={() => searchArea.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()}
          >
            {query.trim() ? "Edit search" : "Search within this domain"}
          </Button>
        )}
        {expanded && !urgent &&
          (!rows.tasks.length && !rows.notes.length ? (
            <output>No tasks or pages here. Check the domain filter or create a page.</output>
          ) : (
            <ConnectionResults key={query} query={query} onRetry={() => summary.current?.focus()} />
          ))}
      </details>
      {/* Explore owns its search field. Its Clear search button also changes
        the value programmatically, without emitting an input event. */}
      <div
        ref={searchArea}
        style={{ display: "contents" }}
        onChangeCapture={(event) => {
          const input = event.target;
          if (input instanceof HTMLInputElement && input.type === "search") search(input.value);
        }}
        onFocusCapture={(event) => {
          const input = event.target;
          if (input instanceof HTMLInputElement && input.type === "search")
            queueMicrotask(() => search(input.value));
        }}
      >
        <Explore />
      </div>
    </>
  );
}

function ConnectionResults({ query, onRetry }: { query: string; onRetry: () => void }) {
  const { rows } = useFlow();
  const [ready, start] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => start(true), 0);
    return () => clearTimeout(timer);
  }, [ready]);
  const index = useMemo(() => {
    if (!ready) return;
    try {
      return relationships(rows, query);
    } catch {
      return null;
    }
  }, [ready, rows, query]);
  if (!ready) return <output>Finding connections…</output>;
  if (!index)
    return (
      <p role="alert">
        Could not load connections.{" "}
        <Button
          onClick={() => {
            onRetry();
            start(false);
          }}
        >
          Try again
        </Button>
      </p>
    );
  if (!index.records.size)
    return <output>No matching tasks or pages. Change or clear Search.</output>;
  return <Connections index={index} />;
}

function Connections({ index }: { index: ReturnType<typeof relationships> }) {
  const [trail, visit] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, restrict] = useState<StartingFilter>("all");
  const starts = useMemo(() => index.starts(filter), [index, filter]);
  const path = trail.filter((key) => index.records.has(key));
  const selected = trail.at(-1);
  const record = selected ? starts.find((item) => item.key === selected) : starts[0];
  const controls = (
    <>
      <Select
        label="Starting points"
        items={startingFilters}
        value={filter}
        onChange={(event) => {
          restrict(event.target.value as StartingFilter);
          visit([]);
        }}
      />
      <output style={{ display: "block", marginBlock: 8 }} aria-atomic="true">
        {!starts.length
          ? "No starting points here. Change the starting point filter, domain or search."
          : !record
            ? "That item is no longer in these results. Choose a starting point."
            : `${starts.length} starting ${starts.length === 1 ? "point" : "points"} in these results`}
      </output>
      {!starts.length && filter !== "all" && (
        <Button
          className="link"
          onClick={() => {
            restrict("all");
            visit([]);
            requestAnimationFrame(() => heading.current?.focus());
          }}
        >
          Show all starting points
        </Button>
      )}
      {starts.length > 0 && (
        <Select
          label="Start with"
          items={{
            ...(!record ? { none: "Choose a starting point" } : {}),
            ...Object.fromEntries(starts.map((item) => [item.key, item.title + " · " + item.kind])),
          }}
          value={record?.key ?? "none"}
          onChange={(event) => visit([event.target.value])}
        />
      )}
    </>
  );
  if (!record) return <div>{controls}</div>;
  const previous = index.records.get(path.at(-2) ?? "");
  const items = Object.fromEntries(
    Array.from(index.records, ([key, item]) => [key, item.title + " · " + item.kind])
  );
  function navigate(next: string[]) {
    restrict("all");
    visit(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  const origin = record.key;
  function follow(key: string) {
    navigate([...(path.length ? path : [origin]), key].slice(-30));
  }
  const matches = index.related(record.key);
  const tasks = matches.filter(({ item, direct }) => direct && item.open);
  const pages = matches.filter(({ item, direct }) => direct && item.kind !== "task");
  return (
    <div>
      {controls}
      <h3 ref={heading} tabIndex={-1} dir="auto" style={{ marginBlockStart: 16 }}>
        {record.title}
      </h3>
      {previous && (
        <Button className="link" onClick={() => navigate(path.slice(0, -1))}>
          Back to <bdi>{previous.title}</bdi>
        </Button>
      )}
      {record.open && <CoachTarget key={"coach:" + record.key} task={record} pages={pages} />}
      {record.kind !== "task" && tasks.length > 0 ? (
        <PageStep key={"step:" + record.key} page={record} tasks={tasks} />
      ) : !record.open && coachGuard(record.title, record.text) === "help" ? (
        <Help />
      ) : null}
      {index.records.size > 1 && (
        <PathFinder key={"path:" + origin} index={index} origin={origin} items={items} follow={follow} />
      )}
      <Neighbours key={origin} matches={matches} follow={follow} />
    </div>
  );
}

function PathFinder({
  index,
  origin,
  items,
  follow,
}: {
  index: ReturnType<typeof relationships>;
  origin: string;
  items: Record<string, string>;
  follow: (key: string) => void;
}) {
  const [end, choose] = useState("");
  const summary = useRef<HTMLElement>(null);
  const [tasksOnly, filter] = useState(false);
  const [expanded, expand] = useState(false);
  const routes = useMemo(() => expanded ? index.routesFrom(origin) : null, [expanded, index, origin]);
  const tasks = routes?.openTasks ?? [];
  const destinations = tasksOnly
    ? Object.fromEntries(tasks.map(({ item, distance }) => [
        item.key,
        item.title + " · " + distance + (distance === 1 ? " link" : " links"),
      ]))
    : Object.fromEntries(Object.entries(items).filter(([key]) => key !== origin));
  const destination = Object.hasOwn(destinations, end) ? index.records.get(end) : undefined;
  const steps = useMemo(
    () => (destination && routes ? routes.pathTo(end) : []),
    [destination, routes, end]
  );
  const guard = useMemo(() => {
    const start = index.records.get(origin);
    if (!start || !destination) return;
    return routeGuard([start, ...(steps.length ? steps.map(({ item }) => item) : [destination])]);
  }, [index, origin, destination, steps]);
  return (
    <details
      style={{ marginBlock: 12 }}
      onToggle={(event) => expand(event.currentTarget.open)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        summary.current?.focus();
      }}
    >
      <summary ref={summary} style={{ cursor: "pointer", paddingBlock: 10 }}>
        Find a path
      </summary>
      <div className="line">
        <Button
          aria-pressed={tasksOnly}
          onClick={() => {
            filter(!tasksOnly);
            choose("");
          }}
        >
          Reachable open tasks only
        </Button>
      </div>
      <Select
        label="Destination"
        disabled={tasksOnly && !tasks.length}
        items={{ none: tasksOnly ? "Choose an open task" : "Choose another task or page", ...destinations }}
        value={destination?.key ?? "none"}
        onChange={(event) => choose(event.target.value === "none" ? "" : event.target.value)}
      />
      <output style={{ display: "block", marginBlock: 8 }} aria-atomic="true">
        {tasksOnly && !tasks.length
          ? "No open tasks reachable here. Turn off the filter or change Search."
          : tasksOnly && !end
          ? "Open tasks are listed nearest first. Choose one to see its path."
          : !end
          ? "Follow saved links within these results."
          : !destination
            ? "Destination no longer in these results."
            : steps.length
              ? `Shortest path · ${steps.length} ${steps.length === 1 ? "link" : "links"}`
              : "No path through saved links here. Try another destination or change the filters."}
      </output>
      {guard === "help" ? (
        <Help />
      ) : steps.length > 0 && destination?.open ? (
        <section aria-label="Destination coach">
          <h4 style={{ fontSize: "inherit" }}>
            Local step for <bdi>{destination.title}</bdi>
          </h4>
          {guard === "medicine" ? (
            <output>Local coach steps are unavailable for medicine questions.</output>
          ) : (
            <LocalStep key={destination.key} task={destination} destination />
          )}
        </section>
      ) : null}
      {steps.length > 0 && (
        <ol aria-label="Path through saved links">
          {steps.map(({ item, reason }) => (
            <li key={item.key}>
              {reason}{" "}
              <Button className="link" onClick={() => follow(item.key)}>
                <bdi>{item.title}</bdi> · {item.kind}
              </Button>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

type Match = ReturnType<ReturnType<typeof relationships>["related"]>[number];

function Neighbours({ matches, follow }: { matches: Match[]; follow: (key: string) => void }) {
  const [limit, show] = useState(5);
  const [direct, restrict] = useState(false);
  const indirect = matches.some((match) => !match.direct);
  const [kind, filter] = useState<"all" | "open" | "pages">("all");
  const openOnly = kind === "open";
  const pagesOnly = kind === "pages";
  const list = useRef<HTMLUListElement>(null);
  const visible = matches.filter(
    (match) =>
      (!indirect || !direct || match.direct) &&
      (!openOnly || match.item.open) &&
      (!pagesOnly || match.item.kind !== "task")
  );
  function more() {
    show(limit + 5);
    requestAnimationFrame(() => list.current?.children[limit]?.querySelector("button")?.focus());
  }
  return (
    <>
      <div className="line">
        {indirect && (
          <Button
            aria-pressed={direct}
            onClick={() => {
              restrict(!direct);
              show(5);
            }}
          >
            Direct links only
          </Button>
        )}
        {(openOnly || matches.some(({ item }) => item.open)) && (
          <Button
            aria-pressed={openOnly}
            onClick={() => {
              filter(openOnly ? "all" : "open");
              show(5);
            }}
          >
            Open tasks only
          </Button>
        )}
        {(pagesOnly || matches.some(({ item }) => item.kind !== "task")) && (
          <Button
            aria-pressed={pagesOnly}
            onClick={() => {
              filter(pagesOnly ? "all" : "pages");
              show(5);
            }}
          >
            Pages only
          </Button>
        )}
      </div>
      <output aria-atomic="true" style={{ display: "block", marginBlock: 8 }}>
        {visible.length
          ? `Showing ${Math.min(limit, visible.length)} of ${visible.length} related ${visible.length === 1 ? "item" : "items"}`
          : pagesOnly
            ? "No pages match. Turn off a filter to see more."
            : openOnly
              ? "No open tasks match. Turn off a filter to see more."
              : direct && indirect
                ? "No direct links. Turn off Direct links only to see shared connections."
                : "No connections here yet. Try linking a page with [[Page title]]."}
      </output>
      <ul ref={list} aria-label="Related tasks and pages" style={{ listStyle: "none", padding: 0 }}>
        {visible.slice(0, limit).map(({ item, reason, via }) => (
          <li key={item.key} style={{ marginBlockEnd: 12 }}>
            {via ? (
              <Button className="link" onClick={() => follow(via.key)}>
                Through {via.kind} <bdi>{via.title}</bdi>
              </Button>
            ) : (
              <span dir="auto">{reason}</span>
            )}
            <div className="line">
              <Button className="link" onClick={() => follow(item.key)}>
                Explore <bdi>{item.title}</bdi>
              </Button>
              {item.screen && (
                <To
                  className="link"
                  screen={item.screen}
                  id={item.id}
                  aria-label={`Open ${item.kind} ${item.title}`}
                >
                  Open {item.kind}
                </To>
              )}
            </div>
          </li>
        ))}
      </ul>
      {visible.length > limit && <Button onClick={more}>More related items</Button>}
    </>
  );
}

// Starting from a page requires an explicit task choice. Never silently
// substitute another task if an edit or a domain change removes the link.
function PageStep({ page, tasks }: { page: Match["item"]; tasks: Match[] }) {
  const [key, choose] = useState("");
  const task = tasks.find(({ item }) => item.key === key)?.item;
  const urgent = !task && coachGuard(page.title, page.text) === "help";
  return (
    <section aria-label="Local coach" style={{ marginBlock: 12 }}>
      <Select
        label="Coach a linked task"
        items={{
          none: "Choose an open task",
          ...Object.fromEntries(tasks.map(({ item }) => [item.key, item.title])),
        }}
        value={task?.key ?? "none"}
        onChange={(event) => choose(event.target.value)}
      />
      {urgent && <Help />}
      {task && <LocalStep key={task.key} task={task} page={page} />}
      {!task && !urgent && key && key !== "none" && (
        <output>Task no longer linked. Choose another open task.</output>
      )}
    </section>
  );
}

function CoachTarget({ task, pages }: { task: Match["item"]; pages: Match[] }) {
  const [selected, choose] = useState(pages[0]?.item.key ?? "none");
  const page = pages.find(({ item }) => item.key === selected)?.item;
  const missing = selected !== "none" && !page;
  return (
    <section aria-label="Local coach" style={{ marginBlock: 12 }}>
      {(missing || pages.length > 0) && (
        <Select
          label="Page for this step"
          items={{
            ...(missing ? { unavailable: "Page no longer linked" } : {}),
            none: "Task only",
            ...Object.fromEntries(pages.map(({ item }) => [item.key, item.title])),
          }}
          value={missing ? "unavailable" : selected}
          onChange={(event) => choose(event.target.value)}
        />
      )}
      {missing && coachGuard(task.title, task.text) === "ready" ? (
        <output>Choose a new target for this step.</output>
      ) : (
        <LocalStep key={page?.key} task={task} page={page} />
      )}
    </section>
  );
}

function LocalStep({
  task,
  page,
  destination = false,
}: {
  task: Match["item"];
  page?: Match["item"];
  destination?: boolean;
}) {
  const [state, set] = useState<"idle" | "busy" | "help" | "medicine" | "error" | "done">("idle");
  const [answer, save] = useState("");
  const [step, advance] = useState<CoachStep>("first");
  const toggle = useRef<HTMLButtonElement>(null);
  const guard = useMemo(
    () => coachGuard(task.title, task.text, page),
    [task.title, task.text, page]
  );
  if (guard === "help" || state === "help") return <Help />;
  if (guard === "medicine" || state === "medicine")
    return (
      <output style={{ display: "block" }}>
        Local coach steps are unavailable for medicine questions.
      </output>
    );
  const target = page ?? task;
  async function preview(request: CoachStep) {
    if (state === "busy") return;
    if (state === "done" && request === "first") {
      set("idle");
      return;
    }
    advance(request);
    set("busy");
    try {
      const result = await domainStep(!!page, undefined, request);
      save(result.firstStep + " " + aboutMinutes(result.minutes));
      set("done");
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      set(code === "help" || code === "medicine" ? code : "error");
    }
  }
  return (
    <>
      <Button
        ref={toggle}
        className={destination ? "link" : undefined}
        onClick={() => preview(state === "error" ? step : "first")}
        aria-expanded={state === "done"}
        aria-busy={state === "busy"}
        aria-disabled={state === "busy"}
      >
        {state === "done"
          ? "Hide coach step"
          : state === "error"
            ? "Retry local coach"
            : destination
              ? "Preview destination step"
              : "Local coach preview"}
      </Button>
      <output aria-atomic="true" style={{ display: "block", marginBlock: 8 }}>
        {state === "busy" && "Preparing a step…"}
        {state === "error" && "Could not prepare a step."}
        {state === "done" && answer}
      </output>
      {state === "done" && step === "first" && (
        <div className="line">
          {(["next", "smaller"] as const).map((action) => (
            <Button
              key={action}
              className="link"
              onClick={() => {
                toggle.current?.focus();
                void preview(action);
              }}
            >
              {action === "next" ? "Next local step" : "Try a smaller step"}
            </Button>
          ))}
        </div>
      )}
      {state === "done" && target.screen && (
        <To screen={target.screen} id={target.id} className="link">
          Open <bdi>{target.title}</bdi>
        </To>
      )}
    </>
  );
}
