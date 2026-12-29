import { lazy, Suspense, type ReactNode } from "react";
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

import { Memories } from "./Memory";
import { Pages } from "./Pages";
import { Personal } from "./Personal";
import { Nags, Notifications } from "./Reach";
import type { Screen } from "./routes";
import { Settings } from "./Settings";
import { Tasks } from "./Tasks";
import { Today } from "./Today";
import { Empty, To, useFlow } from "./ui";
// The wave 3 areas' own styles. The wave 1 ones load from flow.css.
import "./areas/rooms.css";
import "./areas/updates.css";
import "./areas/keys.css";
import "./areas/guide.css";
import "./areas/self.css";

const Beside = process.env.NEXT_PUBLIC_TEMPO_PART_FOCUS === "1" ? lazy(() => import("../parts/focus/Focus")) : null;

/** The list, one room, or every card that waits for a yes. Practice never calls the server. */
function Rooms() {
  const { screen, id, mock } = useFlow();
  if (mock) return <Empty>Rooms are off in practice.</Empty>;
  if (screen === "needsYou") return <NeedsYouScreen />;
  return screen === "room" ? <RoomScreen key={id} id={id} /> : <RoomsScreen />;
}

const Life = lazy(() => import("./Life").then(m => ({ default: m.Life })));
const Calm = process.env.NEXT_PUBLIC_TEMPO_PART_CALM === "1"
  ? lazy(() => import("../parts/calm/Corner")) : null;

/** Which component draws each Workspace screen. Every area owns the files it is sent to. */
export function Content({ screen }: { screen: Screen }): ReactNode {
  switch (screen) {
    case "beside":
      return Beside && <Suspense fallback={<output>Loading…</output>}><Beside /></Suspense>;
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
      return <Suspense fallback="Opening…">
        {screen === "breathwork" && Calm ? <Calm><Life /></Calm> : <Life />}
      </Suspense>;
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
    case "activity":
    case "insights":
    case "search":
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
