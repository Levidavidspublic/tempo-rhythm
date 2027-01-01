import { lazy, Suspense, type ReactNode } from "react";
import { PersonalSettings } from "./PersonalSettings";
import { Help, useHelpGate } from "../coach-crisis/Help";
import { HelpForm } from "./HelpForm";
import { NeedsYouScreen } from "@/components/rooms/NeedsYou";
import { RoomsScreen } from "@/components/rooms/RoomList";
import { RoomScreen } from "@/components/rooms/RoomView";
import { Access, AccessLink, AgentAlerts } from "./Access";
import { AgentsPage } from "./AgentsPage";
import { WhoAnswers } from "./WhoAnswers";
import { Calendar } from "./Calendar";
import { Capture } from "./Capture";
import { Chat, Coach } from "./Coach";
import { Guide } from "./Guide";
import { Jobs } from "./Jobs";
import { Life } from "./Life";
import { Memories } from "./Memory";
import { Pages } from "./Pages";
import { Personal } from "./Personal";
import { Nags, Notifications } from "./Reach";
import { calmEnabled, focusEnabled, routes, searchEnabled, type Screen } from "./routes";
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

const Beside = focusEnabled ? lazy(() => import("../parts/focus/Focus")) : null;
const Tutor = process.env.NEXT_PUBLIC_TEMPO_PART_TUTOR === "1" ? lazy(() => import("../parts/tutor/Tutor")) : null;
// Search and its dashboard dependencies are only needed on Explore screens.
const Explore = lazy(() => import("./Explore").then(({ Explore }) => ({ default: Explore })));
const Search = searchEnabled ? lazy(() => import("../parts/search/Search")) : null;
const LifeRooms = routes.lifeRooms ? lazy(() => import("../parts/rooms/Rooms")) : null;
const Shelf = routes.addons ? lazy(() => import("../parts/addons/Shelf")) : null;
const Play = routes.play ? lazy(() => import("../parts/play/Play")) : null;
const Hobby = routes.hobby ? lazy(() => import("../parts/hobby/Hobby")) : null;
const Local = routes.local ? lazy(() => import("../parts/local/Local")) : null;

function SearchScreen() {
  const { mock, uid } = useFlow();
  return Search && !mock ? <Search key={uid} /> : <Explore />;
}

/** The list, one room, or every card that waits for a yes. Practice never calls the server. */
function Rooms() {
  const { screen, id, mock } = useFlow();
  if (mock) return <Empty>Rooms are off in practice.</Empty>;
  if (screen === "needsYou") return <NeedsYouScreen />;
  if (LifeRooms && screen === "lifeRooms")
    return <Suspense fallback={<output>Opening rooms…</output>}><LifeRooms /></Suspense>;
  return screen === "room" ? <RoomScreen key={id} id={id} /> : <RoomsScreen />;
}

const Calm = calmEnabled
  ? lazy(() => import("../parts/calm/Corner")) : null;

/** Which component draws each Workspace screen. Every area owns the files it is sent to. */
const Workshop = process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP === "1" ? lazy(() => import("../parts/workshop")) : null;
export function Content({ screen, writingTools }: { screen: Screen; writingTools?: ReactNode }): ReactNode {
  switch (screen) {
    case "beside":
      return Beside && <Suspense fallback={<output>Loading…</output>}><Beside /></Suspense>;
    case "tutor":
      return Tutor && <Suspense fallback={<p>Opening tutor…</p>}><Tutor Help={Help} HelpForm={HelpForm} useHelpGate={useHelpGate} /></Suspense>;
    case "workshop": return Workshop ? <Suspense fallback={null}><Workshop /></Suspense> : null;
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
      if (screen === "breathwork" && Calm)
        return <Suspense fallback="Opening…"><Calm><Life /></Calm></Suspense>;
      return <Life />;
    case "coach":
      return <Coach />;
    case "chat":
      return <Chat />;
    case "jobs":
      return <Jobs />;
    case "rooms":
    case "lifeRooms":
    case "room":
    case "needsYou":
      return <Rooms />;
    case "agentMap":
      return <AgentsPage />;
    case "aiKeys":
      return <WhoAnswers />;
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
    case "preferences":
    case "profile":
    case "settings":
      return (
        <>
          <div>
            <AccessLink />
          </div>
          <PersonalSettings />
        </>
      );
    case "history":
      return <Personal />;
    case "addons":
      return Shelf && <Suspense fallback={null}><Shelf /></Suspense>;
    case "style":
      return routes.style && <Suspense fallback={null}>{writingTools}</Suspense>;
    case "play":
      return Play && <Suspense fallback={null}><Play /></Suspense>;
    case "hobby":
      return Hobby && <Suspense fallback={null}><Hobby /></Suspense>;
    case "local":
      return Local && <Suspense fallback={null}><Local /></Suspense>;
    case "search":
      return <Suspense fallback={null}>{Search ? <SearchScreen /> : <Explore />}</Suspense>;
    case "activity":
    case "insights":
    case "marketplace":
    case "plugin":
    case "modules":
    case "preview":
    case "study":
    case "command":
    case "empty":
      return <Suspense fallback={null}><Explore /></Suspense>;
    case "onboarding":
    case "signIn":
    case "signUp":
    case "verify":
      return <To screen="today" />;
    default:
      return <Settings />;
  }
}
