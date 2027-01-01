import { CoachTools } from "./glass/CoachTools";
import { Controls, PrintSettings, usePrintTheme } from "./glass/Controls";
import { Drop } from "./glass/Dock";
import { greeting } from "../look/days";
import { useNewLook } from "../look/mark";
import { PersonMenu } from "../look/PersonMenu";
import { Sidebar, SidebarProvider } from "@/components/ui/sidebar";
import {
  BookOpen,
  CalendarDays,
  CheckSquare,
  Ellipsis,
  House,
  Inbox,
  CircleAlert,
  MessageSquare,
  PanelLeft,
  Plus,
  SlidersHorizontal,
  LogOut,
  Search,
  Sun,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTheme } from "@/components/providers/ThemeProvider";
import { HelpLink } from "@/components/help/HelpLink";
import { GUIDE_FILE, isHelpScreen } from "@/components/help/text";
import { routes, screenName, type Screen } from "./routes";
import { Button } from "./ui";

// Shared parts and paper pages mount without the glass layout or its providers.
function observeLook(change: () => void) {
  const watch = new MutationObserver(change);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-look"] });
  return () => watch.disconnect();
}
const hasGlass = () => document.documentElement.dataset.look === "glass";
function useGlass() {
  return useSyncExternalStore(observeLook, hasGlass, () => false);
}

// The seal and metronome are static, hand-drawn SVGs in art.
export function Brand() {
  return (
    <span className="brand" dir="ltr">
      <span className="seal" aria-hidden="true" />
      <span className="print-wordmark">Tempo Flow</span>
    </span>
  );
}

export function Mascot({ pose = "steady" }: { pose?: "steady" | "leaning" | "resting" }) {
  return <span aria-hidden="true" className="mascot" data-pose={pose} />;
}

const groups = {
  today: ["today", "weekly", "daily", "journal", "insights", "activity", "notifications", "dump"],
  tasks: [
    "tasks",
    "priority",
    "energy",
    "checklists",
    "goals",
    "goal",
    "progress",
    "projects",
    "project",
    "board",
    "nags",
  ],
  calendar: ["plan", "calendar", "tracking", "movement", "breathwork"],
  notes: ["notes", "page", "newPage", "study"],
  coach: ["coach", "chat", "jobs", "rooms", "lifeRooms", "room", "needsYou", "agentMap", "guide", "history"],
  templates: [
    "templates",
    "sketch",
    "builder",
    "run",
    "editor",
    "modules",
    "preview",
    "marketplace",
    "plugin",
  ],
  habits: ["habits", "habit", "routines", "routine"],
  settings: [
    "settings",
    "preferences",
    "profile",
    "founder",
    "memory",
    "importMemory",
    "aiKeys",
    "integrations",
    "privacy",
    "approvals",
    "billing",
    "trial",
  ],
  command: ["search", "command", "empty"],
} satisfies Partial<Record<Screen, Screen[]>>;

export function parent(screen: Screen) {
  return (Object.keys(groups) as (keyof typeof groups)[]).find((k) =>
    (groups[k] as Screen[]).includes(screen)
  );
}

export function PageTitle({ screen, day, name, hour = 12, hebrew }: {
  screen: Screen;
  day: string;
  /** What the person is called, only when it is a name. */
  name?: string;
  hour?: number;
  hebrew?: boolean;
}) {
  const glass = useGlass();
  const fresh = useNewLook();
  const area = parent(screen);
  const crumb = area && area !== screen ? screenName(area) : "Pages";
  if (screen === "today") {
    const date = new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(day));
    if (fresh) return (
      <div className="page-head">
        <time className="display" dateTime={day}>{date}</time>
        <h1 className="look-title">
          <span className="sr-only">{routes.today.en}. </span>
          <span lang={hebrew ? "he" : "en"}>{greeting(hour, hebrew)}{name && <>{hebrew ? " " : ", "}<bdi>{name}</bdi></>}</span>
        </h1>
        {/* A note about the feeling that matters now. The choice itself is behind the person. */}
        <div className="day-slot" />
        {isHelpScreen(screen) && <HelpLink name={GUIDE_FILE[screen]} />}
      </div>
    );
    return (
      <div className="page-head">
        <h1 className="eyebrow">{routes.today.en}</h1>
        <time className="display" dateTime={day}>
          {date}
        </time>
        <span className="tag">Daily</span>
        {/* Today puts the feeling here, so it can never lie on the date. */}
        <div className="day-slot" />
        {isHelpScreen(screen) && <HelpLink name={GUIDE_FILE[screen]} />}
      </div>
    );
  }
  return (
    <div className="page-head">
      {screen !== "onboarding" && <p className="eyebrow">{crumb}</p>}
      <h1 className="display">{screenName(screen)}</h1>
      {glass && screen === "settings" && <PrintSettings />}
      {isHelpScreen(screen) && <HelpLink name={GUIDE_FILE[screen]} />}
    </div>
  );
}

type NavProps = {
  screen: Screen;
  go: (key: Screen) => void;
  coach?: () => void;
  panel?: boolean;
  coachNotice?: string;
  find?: () => void;
  more?: () => void;
};
const icons = {
  today: Sun,
  notifications: Inbox,
  calendar: CalendarDays,
  tasks: CheckSquare,
  notes: BookOpen,
  coach: MessageSquare,
  rooms: House,
  needsYou: CircleAlert,
  command: Ellipsis,
  settings: SlidersHorizontal,
};
export function formatMenuCount(count: number) {
  return count >= 100 ? "99+" : String(count);
}

export function MenuCount({ count }: { count?: number }) {
  if (!count || count < 1) return null;
  const shown = formatMenuCount(count);
  return (
    <span className="menu-count" dir="ltr">
      {count >= 100 ? (
        <>
          <span aria-hidden="true">{shown}</span>
          <span className="sr-only">{count}</span>
        </>
      ) : (
        shown
      )}
    </span>
  );
}

const foldKey = "tempo.menu.folded";
export function Rail({
  screen,
  go,
  coach,
  panel,
  coachNotice,
  find,
  more,
  counts,
}: NavProps & { counts?: Partial<Record<Screen, number>> }) {
  const glass = useGlass();
  const [folded, fold] = useState(() => {
    try {
      return localStorage.getItem(foldKey) === "true";
    } catch {
      return false;
    }
  });
  const change = (open: boolean) => {
    fold(!open);
    try {
      localStorage.setItem(foldKey, String(!open));
    } catch {
      /* Session only. */
    }
  };
  const link = (key: keyof typeof icons) => {
    const Icon = icons[key];
    const name = screenName(key);
    const count = counts?.[key];
    return (
      <Button
        key={key}
        aria-current={key === screen ? "page" : undefined}
        aria-label={key === "coach" ? "Coach panel" : name}
        aria-expanded={key === "coach" ? panel : undefined}
        aria-description={key === "coach" && coachNotice ? coachNotice : count ? `${count} waiting` : undefined}
        title={folded ? name : undefined}
        onClick={
          key === "coach" && coach ? coach : key === "command" && more ? more : () => go(key)
        }
      >
        <Icon aria-hidden="true" size={17} />
        {key === "coach" && coachNotice && <span className="waiting-dot" aria-hidden="true" />}
        <span>{name}</span>
        <MenuCount count={count} />
      </Button>
    );
  };
  return (
    <aside className="rail" data-folded={folded}>
      <SidebarProvider open={!folded} onOpenChange={change}>
        <Sidebar collapsible="none">
          <div className="line">
            <Brand />
            <Button
              className="quiet-button fold"
              aria-label={folded ? "Expand menu" : "Fold menu"}
              aria-expanded={!folded}
              onClick={() => change(folded)}
            >
              <PanelLeft size={17} />
            </Button>
          </div>
          <Button
            className="jump quiet-button"
            aria-label="Find"
            onClick={find ?? (() => go("command"))}
          >
            <Search size={17} />
            <span>Find</span>
            <kbd>⌘ K</kbd>
          </Button>
          <nav aria-label="Main">
            {link("today")}
            {link("notifications")}
            {link("calendar")}
            {link("tasks")}
            {link("notes")}
            {link("coach")}
          </nav>
          <nav aria-label="Agents and more">
            {link("rooms")}
            {link("needsYou")}
            {link("command")}
          </nav>
          <nav aria-label="Settings">{link("settings")}</nav>
        </Sidebar>
      </SidebarProvider>
      {glass && <Drop place={screen + String(panel) + String(folded)} />}
    </aside>
  );
}

export function Dock({ screen, go, coach, panel, coachNotice }: NavProps) {
  const glass = useGlass();
  return (
    <nav className="dock" aria-label="Main">
      {(["today", "tasks", "dump", "notes", "coach"] as const).map((key) => {
        const Icon = key === "dump" ? Plus : icons[key];
        return (
          <Button
            key={key}
            aria-current={key === screen ? "page" : undefined}
            aria-label={
              key === "coach" ? "Coach panel" : key === "dump" ? "Empty your head" : undefined
            }
            aria-expanded={key === "coach" ? panel : undefined}
            aria-description={key === "coach" ? coachNotice : undefined}
            data-selected={key === parent(screen)}
            onClick={key === "coach" && coach ? coach : () => go(key)}
          >
            <Icon size={20} aria-hidden="true" />
            {key === "dump" ? null : key === "notes" ? "Pages" : routes[key].en}
            {key === "coach" && coachNotice && <span className="waiting-dot" aria-hidden="true" />}
          </Button>
        );
      })}
      {glass && <Drop place={screen + String(panel)} />}
    </nav>
  );
}

function watchPhoneBar(change: () => void) {
  const media = matchMedia("(max-width: 640px)");
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
const isPhoneBar = () => matchMedia("(max-width: 640px)").matches;
function usePhoneBar() {
  return useSyncExternalStore(watchPhoneBar, isPhoneBar, () => false);
}

export function TopBar({
  waiting,
  find,
  more,
  intro,
  name,
  mock,
  go,
  exit,
  counts,
}: {
  counts?: Partial<Record<Screen, number>>;
  find?: () => void;
  more?: () => void;
  waiting: boolean;
  intro: boolean;
  name: string;
  mock: boolean;
  go: (key: Screen) => void;
  exit: () => void;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => Array.from(s)[0])
    .join("")
    .toLocaleUpperCase();
  const glass = useGlass();
  const phone = usePhoneBar();
  const menuExit = glass && phone && !intro;
  const [menuOpen, setMenuOpen] = useState(false);
  const showMenu = menuExit && menuOpen;
  const menuWrap = useRef<HTMLDivElement>(null);
  const avatarBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!showMenu) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setMenuOpen(false);
      avatarBtn.current?.focus();
    }
    function onOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menuWrap.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function onFocus(event: FocusEvent) {
      if (event.target instanceof Node && !menuWrap.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onFocus);
    };
  }, [showMenu]);
  const leave = mock ? "Exit practice" : "Sign out";
  const fresh = useNewLook();
  if (fresh) return (
    <header className="topbar">
      <Brand />
      <div className="look-pill look-glass">
        <Controls mock={mock} />
        <CoachTools />
        {find && (
          <Button className="quiet-button phone-find" aria-label="Find" onClick={find}>
            <Search aria-hidden="true" size={20} />
          </Button>
        )}
        {intro ? (
          <Button aria-label={leave} className="quiet-button exit" onClick={exit}>
            <LogOut aria-hidden="true" size={18} />
            <span>{leave}</span>
          </Button>
        ) : (
          <PersonMenu name={name} initials={initials} leave={leave} exit={exit} go={go} more={more} waiting={waiting} counts={counts} />
        )}
      </div>
    </header>
  );
  return (
    <header className="topbar">
      {glass && <><Controls mock={mock} /><CoachTools /></>}
      <Brand />
      <div className="status">
        <Mascot />
        <span>{mock ? "Practice" : "Steady"}</span>
      </div>

      {more && (
        <Button
          className="quiet-button phone-find"
          onClick={more}
          aria-description={waiting ? "Items waiting in Inbox or Needs your yes" : undefined}
        >
          More
          {waiting && <span className="waiting-dot" aria-hidden="true" />}
        </Button>
      )}
      {find && (
        <Button className="quiet-button phone-find" aria-label="Find" onClick={find}>
          <Search size={19} />
        </Button>
      )}
      {!intro &&
        (menuExit ? (
          <div ref={menuWrap} className="avatar-wrap">
            <Button
              ref={avatarBtn}
              className="quiet-button avatar"
              aria-label="Profile"
              aria-haspopup="menu"
              aria-expanded={showMenu}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span>{initials || <UserRound size={18} />}</span>
            </Button>
            {showMenu && (
              <nav className="avatar-menu" aria-label="Account">
                <Button
                  className="quiet-button avatar-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    go("profile");
                  }}
                >
                  <UserRound size={18} aria-hidden="true" />
                  <span>Profile</span>
                </Button>
                <Button
                  className="quiet-button avatar-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    exit();
                  }}
                >
                  <LogOut size={18} aria-hidden="true" />
                  <span>{leave}</span>
                </Button>
              </nav>
            )}
          </div>
        ) : (
          <Button className="quiet-button avatar" aria-label="Profile" onClick={() => go("profile")}>
            <span>{initials || <UserRound size={18} />}</span>
          </Button>
        ))}
      {!menuExit && (
        <Button aria-label={leave} className="quiet-button exit" onClick={exit}>
          <LogOut size={18} />
          <span>{leave}</span>
        </Button>
      )}
    </header>
  );
}

function watchScheme(change: () => void) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
const prefersDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
const light = () => false;
// A practice preference belongs only to this shell, not the legacy document.
export function useZenTheme(preference?: string | null) {
  const theme = usePrintTheme(preference);
  const { resolvedTheme } = useTheme();
  const dark = useSyncExternalStore(watchScheme, prefersDark, light);
  return theme === "system" ? (dark ? "dark" : "light") : (theme ?? resolvedTheme);
}
