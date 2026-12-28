import { useMemo, useState, type ReactNode } from "react";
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
import { relationships } from "./relationships";
import { domainStep } from "./domainCoach";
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
      return (
        <>
          <RelatedSearch />
          <Explore />
        </>
      );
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
    return null;
  if (!rows.tasks.length && !rows.notes.length) return null;
  return (
    <details
      className="knowledge"
      style={{ fontSize: "max(18px, 1.125rem)", overflowWrap: "anywhere" }}
      onToggle={(event) => expand(event.currentTarget.open)}
    >
      <summary style={{ cursor: "pointer", paddingBlock: 10 }}>
        Explore related tasks and pages
      </summary>
      {expanded && <Connections />}
    </details>
  );
}

function Connections() {
  const { rows } = useFlow();
  const index = useMemo(() => relationships(rows), [rows]);
  const [selected, select] = useState("");
  const record = index.records.get(selected) ?? index.records.values().next().value;
  if (!record) return null;
  const items = Object.fromEntries(
    Array.from(index.records, ([key, item]) => [key, item.title + " · " + item.kind])
  );
  const matches = index.related(record.key);
  return (
    <>
      <Select
        label="Start with"
        items={items}
        value={record.key}
        onChange={(event) => select(event.target.value)}
      />
      <Neighbours
        key={record.key + ":" + matches.some(({ item }) => item.kind !== "task")}
        matches={matches}
        openTask={!!record.open}
      />
    </>
  );
}

function Neighbours({
  matches,
  openTask,
}: {
  matches: ReturnType<ReturnType<typeof relationships>["related"]>;
  openTask: boolean;
}) {
  const [limit, show] = useState(5);
  const [step, setStep] = useState("");
  const linkedPage = matches.some(({ item }) => item.kind !== "task");
  return (
    <>
      {!matches.length && <p>No connections here yet. Try linking a page with [[Page title]].</p>}
      {matches.slice(0, limit).map(({ item, reason }) => (
        <div className="line" key={item.key}>
          <span dir="auto">{reason}</span>
          {item.screen && (
            <To className="link" screen={item.screen} id={item.id}>
              <bdi>{item.title}</bdi>
            </To>
          )}
        </div>
      ))}
      {matches.length > limit && (
        <Button onClick={() => show(limit + 5)}>More related items</Button>
      )}
      {openTask && (
        <>
          <Button
            onClick={async () => {
              const answer = await domainStep(linkedPage);
              setStep(answer.firstStep);
            }}
          >
            Local coach preview
          </Button>
          {step && <output style={{ display: "block", marginBlock: 8 }}>{step}</output>}
        </>
      )}
    </>
  );
}
