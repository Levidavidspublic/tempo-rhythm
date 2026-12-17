import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  type FailureCode,
  fail,
  reason,
  type Session,
  type Tables,
} from "@/lib/insforge/flow/contract";
import { calendar } from "@/lib/insforge/flow/dates";
import { operations, type Undo } from "@/lib/insforge/flow/operations";
import { Onboarding } from "./Auth";
import { Calendar } from "./Calendar";
import { Explore } from "./Explore";
import { Life } from "./Life";
import { Pages } from "./Pages";
import { Personal } from "./Personal";
import { betaRoute, isAuth, resolve, routes, type Screen } from "./routes";
import { Settings } from "./Settings";
import { Tasks } from "./Tasks";
import { type Answer, Button, Context, type Device, Missing, To, type View } from "./ui";

import { Dock, Mascot, PageTitle, Rail, TopBar, useZenTheme } from "./Zen";

type Props = {
  session: Extract<Session, { status: "approved" }>;
  mock: boolean;
  exit: () => void;
  invalidate: () => void;
  path: string;
};
type Snapshot = Pick<View, "rows" | "queue" | "connection"> & { path: string };
const initialDevice = {
  largeText: false,
  readingMode: false,
  reducedMotion: false,
  plainMode: false,
};
export function Workspace({ session, path, mock, exit, invalidate }: Props) {
  const { lang, setLang } = useLocale();
  const { client } = session;
  const [profile, setProfile] = useState(session.account.profile);
  useEffect(() => setProfile(session.account.profile), [session.account.profile]);
  const account = { ...session.account, profile };
  const uid = account.user.id;
  const active = useRef(false);
  const gen = useRef(0);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FailureCode>();
  const [undo, setUndo] = useState<Undo[]>([]);
  const [saved, setSaved] = useState(false);
  const [focus, setFocus] = useState<View["focus"]>();
  const [memoryReview, setMemoryReview] = useState<View["memoryReview"]>([]);
  const [draft, setDraft] = useState("");
  const [device, setDevice] = useState<Device>(initialDevice);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [now, setNow] = useState(Date.now);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const t = (en: string, he: string) => (lang === "he" ? he : en);
  const route = resolve(path);
  const needsIntro = !profile?.onboardedAt;
  const screen = needsIntro ? "onboarding" : (route?.screen ?? "today");
  // Static sheet destinations use a session-local selection, never a query string.
  const [selection, select] = useState<{ screen: Screen; id: string }>();
  const id = route?.id || (selection?.screen === screen ? selection.id : "");
  const denied = screen === "approvals" && !account.access?.isAdmin;
  const valid = !!route?.valid && !denied;
  const go = useCallback((s: Screen, id?: string) => {
    if (!active.current) return;
    const url = routes[s].path.replace(":id", id ?? "");
    if (!(mock ? resolve(url)?.valid : betaRoute(url))) return;
    select(id && !routes[s].path.includes(":") ? { screen: s, id } : undefined);
    history.pushState(null, "", url);
    window.scrollTo(0, 0);
  }, [mock]);
  const invalidateRef = useRef(invalidate);
  useEffect(() => {
    invalidateRef.current = invalidate;
  }, [invalidate]);
  useEffect(() => {
    active.current = true;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    const resetSelection = () => select(undefined);
    window.addEventListener("popstate", resetSelection);
    const key = (e: KeyboardEvent) => {
      if (!needsIntro && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        go("command");
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      active.current = false;
      gen.current++;
      clearInterval(timer);
      window.removeEventListener("keydown", key);
      window.removeEventListener("popstate", resetSelection);
    };
  }, [go, needsIntro]);
  useEffect(() => {
    if (needsIntro && path !== "/onboarding") history.replaceState(null, "", "/onboarding");
    if (!needsIntro && (screen === "onboarding" || isAuth(screen)))
      history.replaceState(null, "", "/today");
  }, [path, screen, needsIntro]);
  const report = useCallback((err: unknown) => {
    if (!active.current) return;
    const code = reason(err);
    if (["session", "approval", "forbidden"].includes(code)) {
      invalidateRef.current();
      return;
    }
    setFailure(code);
  }, []);
  const load = useCallback(async () => {
    const seq = ++gen.current;
    const rows = {} as Tables;
    try {
      const reads = valid ? routes[screen].read : [];
      await Promise.all(
        [...reads, "user_preferences" as const].map(async (key) => {
          let data = await client.list(uid, key);
          if (key === "flow_items") {
            const kind =
              screen === "study"
                ? "card"
                : screen === "routine" || screen === "routines"
                  ? "routine"
                  : "module";
            data = data.filter((r) => "kind" in r && r.kind === kind);
          }
          Object.assign(rows, { [key]: data });
        })
      );
      const queue = screen === "approvals" && valid ? await client.approvals(uid) : [];
      const connection =
        screen === "integrations" && valid ? await client.connectionStatus(uid) : null;
      if (seq !== gen.current || !active.current) return;
      setSnapshot({ path, rows, queue, connection });
      const locale = rows.user_preferences[0]?.locale;
      if (locale) setLang(locale);
    } catch (e) {
      if (seq === gen.current) {
        setSnapshot(undefined);
        report(e);
      }
    }
  }, [client, uid, screen, path, valid, report, setLang]);
  useEffect(() => {
    setFailure(undefined);
    setSaved(false);
    void load();
    return () => {
      gen.current++;
    };
  }, [load]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2600);
    return () => clearTimeout(timer);
  }, [saved]);
  const data = snapshot?.path === path ? snapshot : undefined;
  const pref = data?.rows.user_preferences[0];
  const cal = calendar(pref?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  const theme = useZenTheme(pref?.theme);
  const ops = operations(client, uid, (item) => {
    if (active.current)
      setUndo((prev) => [
        item,
        ...prev.filter((u) => u.id !== item.id && u.expiresAt > Date.now()),
      ]);
  });
  const reloadNeeded =
    failure && ["stale", "conflict", "missing", "expired", "unconfirmed"].includes(failure);
  const run: View["run"] = async (write, after) => {
    if (lock.current || reloadNeeded) return;
    const seq = gen.current;
    lock.current = true;
    setBusy(true);
    setFailure(undefined);
    setSaved(false);
    try {
      await write();
      if (!active.current || seq !== gen.current) return;
      after?.();
      setSaved(true);
      await load();
    } catch (e) {
      if (seq === gen.current) report(e);
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  };
  const view: View | undefined = data && {
    failure,
    ...ops,
    ...data,
    t,
    lang,
    go,
    uid,
    screen,
    id,
    run,
    day: cal.date(now),
    cal,
    account,
    mock,
    exit,
    client,
    prefs: pref ?? {},
    focus,
    setFocus,
    memoryReview,
    setMemoryReview,
    draft,
    setDraft,
    answers,
    device,
    toggle: (key) => setDevice((prev) => ({ ...prev, [key]: !prev[key] })),
    answer: (id, a) => setAnswers((prev) => ({ ...prev, [id]: a })),
    preferences: async (patch) => {
      if (pref) await ops.update("user_preferences", pref._id, patch);
      else await ops.create("user_preferences", patch);
    },
    refreshAccount: async () => {
      const fresh = await client.account();
      if (fresh.user.id !== uid || fresh.access?.status !== "approved") fail("session");
      setProfile(fresh.profile);
    },
  };
  const last = undo.find((item) => item.expiresAt > now);
  const feedback = failure ? (
    <div id="flow-error" role="alert" className="alert">
      {failure === "validation"
        ? t(
            "Check the fields and local dates, then try again.",
            "יש לבדוק את השדות והתאריכים ולנסות שוב."
          )
        : failure === "unconfirmed"
          ? t(
              "Save unconfirmed. Reload and check the record before continuing.",
              "השמירה לא אושרה. יש לרענן ולבדוק את הרשומה לפני המשך."
            )
          : reloadNeeded
            ? t(
                "This record changed or expired. Reload to continue.",
                "הרשומה השתנתה או פגה. יש לרענן כדי להמשיך."
              )
            : failure === "rate-limit"
              ? t("Please wait before trying again.", "יש להמתין לפני ניסיון נוסף.")
              : t(
                  "Couldn’t complete this request. Please retry.",
                  "הבקשה לא הושלמה. אפשר לנסות שוב."
                )}
      <Button
        onClick={() => {
          setFailure(undefined);
          if (reloadNeeded) setSnapshot(undefined);
          void load();
        }}
      >
        {t("Reload", "רענון")}
      </Button>
    </div>
  ) : null;
  return (
    <div
      data-tempo-flow=""
      data-screen={screen}
      data-zen-theme={theme}
      className={`tf${needsIntro ? " auth" : ""}`}
      dir={lang === "he" ? "rtl" : "ltr"}
      lang={lang}
      data-large={device.largeText}
      data-reading={device.readingMode}
      data-plain={device.plainMode}
      data-still={device.reducedMotion}
    >
      <a className="skip" href="#flow-content">
        {t("Skip to content", "דילוג לתוכן")}
      </a>
      {!needsIntro && <Rail screen={screen} t={t} lang={lang} go={go} />}
      <main>
        <TopBar
          name={profile?.name ?? ""}
          intro={needsIntro}
          mock={mock}
          t={t}
          go={go}
          toggle={() =>
            view && !needsIntro
              ? run(() => view.preferences({ locale: lang === "en" ? "he" : "en" }))
              : setLang(lang === "en" ? "he" : "en")
          }
          exit={exit}
        />
        <div
          className="content"
          tabIndex={-1}
          id="flow-content"
          aria-describedby={failure ? "flow-error" : undefined}
        >
          {needsIntro && <Mascot />}
          <PageTitle screen={screen} lang={lang} day={cal.date(now)} t={t} />
          {feedback}
          {last && (
            <div className="undo">
              <span>{t("Change saved", "השינוי נשמר")}</span>
              <Button
                disabled={busy}
                onClick={() =>
                  run(
                    async () => {
                      if (Date.now() >= last.expiresAt) fail("expired");
                      await last.restore();
                    },
                    () => setUndo((prev) => prev.filter((u) => u !== last))
                  )
                }
              >
                {t("Undo", "ביטול")}
              </Button>
            </div>
          )}
          {saved && !last && <output className="saved">{t("Saved", "נשמר")}</output>}
          {view ? (
            <Context.Provider value={view}>
              <fieldset key={path} disabled={busy || !!reloadNeeded} aria-busy={busy}>
                {!valid ? <Missing /> : needsIntro ? <Onboarding /> : <Content screen={screen} />}
              </fieldset>
            </Context.Provider>
          ) : (
            !failure && <output>{t("Loading…", "בטעינה…")}</output>
          )}
        </div>
      </main>
      {!needsIntro && <Dock screen={screen} t={t} lang={lang} go={go} />}
    </div>
  );
}
function Content({ screen }: { screen: Screen }): ReactNode {
  switch (screen) {
    case "today":
    case "dump":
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
    case "memory":
    case "importMemory":
    case "nags":
    case "coach":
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
