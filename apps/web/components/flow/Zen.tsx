import {
  BookOpen,
  CalendarDays,
  CheckSquare,
  LayoutGrid,
  LogOut,
  Search,
  Sun,
  UserRound,
} from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTheme } from "@/components/providers/ThemeProvider";
import type { Lang } from "@/lib/insforge/flow/contract";
import { routes, type Screen } from "./routes";
import { Button, type Translate } from "./ui";

// The mark and poses are the original, static SVGs from the Zen brand kit.
export function Brand() {
  return (
    <span className="brand" dir="ltr">
      <span className="seal" aria-hidden="true" />
      Tempo Flow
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
  coach: ["coach", "history"],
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
    "integrations",
    "privacy",
    "approvals",
    "billing",
    "trial",
  ],
  command: ["search", "command", "empty"],
} satisfies Partial<Record<Screen, Screen[]>>;

function parent(screen: Screen) {
  return (Object.keys(groups) as (keyof typeof groups)[]).find((k) =>
    (groups[k] as Screen[]).includes(screen)
  );
}

export function PageTitle({
  screen,
  lang,
  day,
  t,
}: {
  screen: Screen;
  lang: Lang;
  day: string;
  t: Translate;
}) {
  const area = parent(screen);
  const crumb = area && area !== screen ? routes[area][lang] : t("Pages", "דפים");
  if (screen === "today") {
    const date = new Intl.DateTimeFormat(lang === "he" ? "he-IL" : "en-GB", {
      timeZone: "UTC",
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(day));
    return (
      <div className="page-head">
        <h1 className="eyebrow">{routes.today[lang]}</h1>
        <time className="display" dateTime={day}>
          {date}
        </time>
        <span className="tag">{t("Daily", "יומי")}</span>
      </div>
    );
  }
  return (
    <div className="page-head">
      {screen !== "onboarding" && <p className="eyebrow">{crumb}</p>}
      <h1 className="display">{routes[screen][lang]}</h1>
    </div>
  );
}

type NavProps = { lang: Lang; t: Translate; screen: Screen; go: (key: Screen) => void };
const tabs = {
  today: Sun,
  tasks: CheckSquare,
  notes: BookOpen,
  calendar: CalendarDays,
  command: LayoutGrid,
};

export function Rail({ lang, t, screen, go }: NavProps) {
  const link = (key: Screen) => (
    <Button key={key} aria-current={key === screen ? "page" : undefined} onClick={() => go(key)}>
      {routes[key][lang]}
    </Button>
  );
  return (
    <aside className="rail">
      <span className="brand">Tempo Flow</span>
      <Button className="jump" onClick={() => go("command")}>
        <Search size={17} />
        {t("Search or jump to", "חיפוש או מעבר")}
        <kbd dir="ltr">⌘ K</kbd>
      </Button>
      <nav aria-label={t("Main", "ראשי")}>
        {(["today", "tasks", "coach", "dump"] as const).map(link)}
      </nav>
      <nav aria-label={t("Pages", "דפים")}>
        <p className="eyebrow">{t("Pages", "דפים")}</p>
        {(["notes", "calendar", "projects", "habits", "tracking", "search"] as const).map(link)}
      </nav>
      <nav aria-label={t("More", "עוד")}>
        {link("command")}
        {link("settings")}
      </nav>
    </aside>
  );
}

export function Dock({ lang, t, screen, go }: NavProps) {
  const active = parent(screen);
  return (
    <nav className="dock" aria-label={t("Main", "ראשי")}>
      {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => {
        const Icon = tabs[k];
        return (
          <Button
            key={k}
            aria-current={k === screen ? "page" : undefined}
            data-selected={k === active}
            onClick={() => go(k)}
          >
            <Icon size={20} aria-hidden="true" />
            {k === "command" ? t("More", "עוד") : routes[k][lang]}
          </Button>
        );
      })}
    </nav>
  );
}

export function TopBar({
  intro,
  name,
  mock,
  t,
  go,
  toggle,
  exit,
}: {
  intro: boolean;
  name: string;
  mock: boolean;
  t: Translate;
  go: (key: Screen) => void;
  toggle: () => void;
  exit: () => void;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => Array.from(s)[0])
    .join("")
    .toLocaleUpperCase();
  const leave = mock ? t("Exit practice", "סיום התנסות") : t("Sign out", "יציאה");
  return (
    <header className="topbar">
      <Brand />
      <div className="status">
        <Mascot />
        <span>{mock ? t("Practice", "התנסות") : t("Steady", "יציב")}</span>
      </div>
      <Button className="quiet-button" onClick={toggle}>
        {t("עברית", "English")}
      </Button>
      {!intro && (
        <Button
          className="quiet-button avatar"
          aria-label={t("Profile", "פרופיל")}
          onClick={() => go("profile")}
        >
          <span>{initials || <UserRound size={18} />}</span>
        </Button>
      )}
      <Button aria-label={leave} className="quiet-button exit" onClick={exit}>
        <LogOut size={18} />
        <span>{leave}</span>
      </Button>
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
export function useZenTheme(theme?: string | null) {
  const { resolvedTheme } = useTheme();
  const dark = useSyncExternalStore(watchScheme, prefersDark, light);
  return theme === "system" ? (dark ? "dark" : "light") : (theme ?? resolvedTheme);
}
