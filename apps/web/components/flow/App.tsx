import type { Looks } from "@/lib/parts/looks/model";
import type { attributes } from "../parts/looks/Provider";
import { ChooseTime } from "@/lib/calendar/overlap";
import { displayChoices } from "./settingChoices";
import { type Failure, reconciliationIds } from "@tempo/utils/src/tempo-backend";
import { createPortal } from "react-dom";
import { AnswerFeedback } from "./AnswerFeedback";
import { CoachSession } from "../chat/UniversalChat";
import { roomsApi } from "../rooms/api";
import { useLayers } from "./shell/useLayers";
import {
  Activity,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type FailureCode,
  fail,
  reason,
  type Session,
  type Tables,
} from "@/lib/insforge/flow/contract";
import { displayPreferences, readDisplay, saveDisplay } from "@/lib/device-display";
import { applyTextSize } from "@/lib/settings/textSize";
import { plannedTasks } from "@/lib/projects/store";
import { calendar } from "@/lib/insforge/flow/dates";
import { watchTyped } from "@/lib/self/draft";
import { holdDrafts, letGo } from "@/lib/self/morning";
import { operations, type Undo } from "@/lib/insforge/flow/operations";
import { Onboarding } from "./Auth";
import { clearPrivateDraft, hasPrivateDraft, restorePrivateDraft } from "./Life";
import { Drafts, openDrafts } from "./Pages";
import { WelcomeDoor } from "../parts/welcome/Door";
import { WorkspaceSettings, hasSettingsParts } from "./Settings";
import { Content } from "./registry";
import { betaRoute, isAuth, resolve, routes, type Screen } from "./routes";
import { type Answer, Button, Context, type Device, Missing, type View } from "./ui";

import { nameOf } from "../look/days";
import { useNewLook } from "../look/mark";
import { Dock, Mascot, PageTitle, Rail, TopBar, useZenTheme } from "./Zen";

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Directory, entries, type Entry } from "./shell/Directory";

// A pending receipt can add a task read even on screens that load tasks separately.
const plannedTaskScreens = new Set<Screen>(["today", "plan", "tasks", "project", "board", "daily", "insights"]);

const Find = lazy(() => import("./shell/Find"));
const Feedback = process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK === "1" ? lazy(() => import("../parts/feedback/Launcher")) : null;

const Tavi = process.env.NEXT_PUBLIC_TEMPO_PART_GUIDE === "1" ? lazy(() => import("../parts/guide/Door").catch(() => ({ default: () => null }))) : null;
const Style = process.env.NEXT_PUBLIC_TEMPO_PART_STYLE === "1" ? lazy(() => import("../parts/style/Style")) : null;
const Modes = process.env.NEXT_PUBLIC_TEMPO_PART_MODES === "1" ? lazy(() => import("../parts/modes/Modes")) : null;
const Appearance = process.env.NEXT_PUBLIC_TEMPO_PART_LOOKS === "1" ? lazy(() => import("../parts/looks/Provider")) : null;

function useLocalTools() {
  const [installed, setInstalled] = useState(false);
  const enabled = process.env.NEXT_PUBLIC_TEMPO_PART_LOCAL === "1";
  const selfHosted = process.env.NEXT_PUBLIC_TEMPO_SELF_HOST === "1";
  useEffect(() => {
    if (!enabled || selfHosted || !("tempoShell" in window)) return;
    let current = true;
    void import("@/lib/parts/local/device").then(({ desktop }) => {
      if (current) setInstalled(desktop(window as import("@/lib/parts/local/device").Shell));
    }).catch(() => {});
    return () => { current = false; };
  }, [enabled, selfHosted]);
  return enabled && (selfHosted || installed);
}

type Props = {
  appearance?: { value: Looks; attrs: ReturnType<typeof attributes> };
  session: Extract<Session, { status: "approved" }>;
  mock: boolean;
  exit: () => void;
  invalidate: () => void;
  path: string;
};
type Snapshot = Pick<View, "rows" | "queue" | "connection"> & { path: string };
type GraphModule = typeof import("./Knowledge");

// An unset public variable can survive compilation. Keep the whole graph
// behind a dynamic import, including its store and related-search code.
function GraphWorkspace(props: Props) {
  const [graph, setGraph] = useState<GraphModule>();
  useEffect(() => {
    // Mount once when the module arrives, independent of Suspense's retry timer.
    let active = true;
    void import("./Knowledge").then(
      (module) => { if (active) setGraph(module); },
      (error) => { if (active) setGraph(() => { throw error; }); }
    );
    return () => { active = false; };
  }, []);
  return graph ? <WithDomains {...props} graph={graph} /> : null;
}

function WithDomains({ graph, ...props }: Props & { graph: GraphModule }) {
  const store = graph.useDomains(props.session.account.user.id, props.mock);
  const brief = store.current && graph.domainBrief(store.current, store.choices);
  return <AccountWorkspace {...props} Knowledge={graph.Knowledge} domains={store} brief={brief} />;
}

function hasUnsavedChanges(drafts: ReturnType<typeof openDrafts>) {
  if (drafts.focus || drafts.capture || hasPrivateDraft(drafts)) return true;
  return [...drafts.pages.keys()].some((key) => !key.startsWith("tempo:coach:"));
}

export function Workspace(props: Props) {
  const { account } = props.session;
  if (!Appearance || account.access?.isAgent) return workspace(props);
  // A new identity gets a fresh boundary, including while the account read is pending.
  // Override the shared opening hint before the browser can paint it.
  return (
    <Suspense key={account.user.id} fallback={<output>Opening Tempo…</output>}>
      <style>{`output[data-entry-frame] { color-scheme: light dark !important; }`}</style>
      <Appearance uid={account.user.id} mock={props.mock}>
        {(value, attrs) => workspace({ ...props, appearance: { value, attrs } })}
      </Appearance>
    </Suspense>
  );
}

function workspace(props: Props) {
  if (process.env.NEXT_PUBLIC_DOMAINS === "on") {
    return <GraphWorkspace key={props.session.account.user.id} {...props} />;
  }
  return <AccountWorkspace key={props.session.account.user.id} {...props} />;
}

const watchAddress = (changed: () => void) => {
  window.addEventListener("popstate", changed);
  return () => window.removeEventListener("popstate", changed);
};

function AccountWorkspace({ appearance, session, path: pathname, mock, exit, invalidate, Knowledge, domains, brief }: Props & {
  Knowledge?: GraphModule["Knowledge"];
  domains?: ReturnType<GraphModule["useDomains"]>;
  brief?: string;
}) {
  const { client } = session;
  // The app router passes only the path. A place whose address has a query, such as Life rooms, is a place of its own.
  const search = useSyncExternalStore(watchAddress, () => location.search, () => "");
  const path = search && resolve(pathname + search)?.valid ? pathname + search : pathname;
  // This workspace is keyed by account. Drafts never leave the session.
  const [drafts] = useState(() => {
    const owner = session.account.user.id;
    return holdDrafts(mock ? "practice" : owner, () => {
      const current = openDrafts(mock ? null : owner);
      if (!mock) restorePrivateDraft(current, owner);
      return current;
    });
  });
  useEffect(watchTyped, []);
  const leave = () => {
    let offline = false;
    try {
      offline = !mock && !!localStorage.getItem("tempo:offline:v1:" + session.account.user.id);
    } catch {
      // Unavailable storage must not block sign-out.
    }
    if (offline) {
      if (!window.confirm(
        "Signing out removes unsaved changes and this device’s offline copy, including unsynced words. Cancel to save them online first. Sign out?"
      )) return;
    } else if (hasUnsavedChanges(drafts) &&
      !window.confirm("Leave and discard your unsaved changes?")) return;
    stopRef.current?.();
    // Keep the first account’s theme for the next sign-in if this device had no choice.
    if (!Appearance && !mock && !readDisplay().theme) saveDisplay({ theme: display.theme });
    // Private words live in memory only and go at once.
    clearPrivateDraft(drafts);
    // The live shell clears the drafts once the sign-out is confirmed, so a failed one keeps them.
    if (mock) drafts.clear();
    letGo();
    exit();
  };
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges(drafts)) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts]);
  const [profile, setProfile] = useState(session.account.profile);
  useEffect(() => setProfile(session.account.profile), [session.account.profile]);
  const account = { ...session.account, profile };
  const uid = account.user.id;
  const active = useRef(false);
  const gen = useRef(0);
  const lock = useRef(false);
  const waiting = useRef<Array<() => void>>([]);
  const hiddenFailure = useRef<FailureCode | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FailureCode>();
  const [undo, setUndo] = useState<(Undo & { path: string })[]>([]);
  const [saved, setSaved] = useState<string>();
  const [focus, showFocus] = useState<View["focus"]>(drafts.focus);
  const setFocus: View["setFocus"] = (timer) => {
    drafts.focus = timer;
    drafts.flush();
    showFocus(timer);
  };
  const [memoryReview, setMemoryReview] = useState<View["memoryReview"]>([]);
  const [draft, setDraft] = useState("");
  const [choices, setChoices] = useState(() => mock || Appearance ? {} : readDisplay());
  const [plainMode, setPlainMode] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [now, setNow] = useState(Date.now);
  // Only the coach can use the previous snapshot, and only for display.
  const [snapshot, setSnapshot] = useState<Snapshot>({
    path: "", rows: {} as Tables, queue: [], connection: null,
  });
  const [unavailable, setUnavailable] = useState(false);
  const pending = useRef<{
    resource: "tasks" | "notes" | "templates";
    ids: readonly string[];
  } | null>(null);
  const [receipt, setReceipt] = useState("");
  const lastClose = useRef<{ rect: DOMRect; until: number } | null>(null);
  const route = resolve(path);
  const needsIntro = !profile?.onboardedAt;
  const screen = needsIntro ? "onboarding" : (route?.screen ?? "today");
  // Static sheet destinations use a session-local selection, never a query string.
  const [selection, select] = useState<{ screen: Screen; id: string }>();
  const id = route?.id || (selection?.screen === screen ? selection.id : "");
  const personal = screen === "settings" || screen === "preferences" || screen === "profile";
  const local = useLocalTools();
  const denied = (screen === "approvals" && !account.access?.isAdmin) ||
    (String(screen) === "local" && !local);
  const valid = !!route?.valid && !denied;
  const { coach: visible, narrow, dialog, open, close, navigate } = useLayers();
  const full = (screen === "coach" || screen === "chat") && valid;
  const panel = visible && !full ? "open" : "closed";
  const covered = narrow && panel === "open";
  // A single React tree owns the draft in both locations. Activity pauses the
  // hidden coach's effects so opening it reads the current task list again.
  const [host, setHost] = useState<HTMLDivElement>();
  const [coachNotice, setCoachNotice] = useState<string>();
  const [stopAnswer, setStopAnswer] = useState<(() => void) | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => stopRef.current?.(), []);
  const [focusDraft, requestFocus] = useState(false);
  const pageSlot = useRef<HTMLDivElement>(null);
  const sideSlot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!host && (full || visible)) setHost(document.createElement("div"));
    if (!host) return;
    // Keep the portal alive without leaving a second composer on Chat.
    const slot = full ? pageSlot.current : panel === "open" ? sideSlot.current : null;
    if (slot && coachNotice) setCoachNotice(undefined);
    if (!slot) host.remove();
    else if (host.parentNode !== slot) slot.appendChild(host);
  });
  const coach = () => {
    if (full || location.pathname === routes.coach.path) {
      requestFocus(true);
      return;
    }
    if (visible) return close();
    open();
  };
  useLayoutEffect(() => {
    if (panel === "open") lastClose.current = null;
  }, [panel]);
  useEffect(() => {
    if (panel === "open") document.getElementById("coach-close")?.focus();
  }, [panel]);
  const go = useCallback(
    (s: Screen, id?: string) => {
      if (!active.current) return;
      const url = routes[s].path.replace(":id", id ?? "");
      if (!(mock ? resolve(url)?.valid : betaRoute(url))) return;
      select(id && !routes[s].path.includes(":") ? { screen: s, id } : undefined);
      navigate(url, s === "coach" || s === "chat");
      window.scrollTo(0, 0);
    },
    [mock, navigate]
  );
  const [feedbackRequested, requestFeedback] = useState(false);
  const choose = (key: Entry) => {
    if (key === "reminders") return go("notifications");
    if (key === "feedback") {
      if (dialog) close();
      requestFeedback(true);
      return;
    }
    if (key === "mailbox") return open("mailbox");
    go(key === "updates" ? "agentMap" : key);
  };
  const more = () => open("more");
  const nav = { go, screen, coachNotice, panel: panel === "open", coach, more };
  const invalidateRef = useRef(invalidate);
  useEffect(() => {
    invalidateRef.current = invalidate;
  }, [invalidate]);
  useLayoutEffect(() => {
    active.current = true;
    if (!lock.current) waiting.current.shift()?.();
    const timer = setInterval(() => setNow(Date.now()), 15000);
    const resetSelection = () => select(undefined);
    window.addEventListener("popstate", resetSelection);
    const key = (e: KeyboardEvent) => {
      if (!needsIntro && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector('[role="dialog"]')) open("find");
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
  }, [needsIntro, open]);
  useEffect(() => {
    if (needsIntro && path !== "/onboarding") history.replaceState(null, "", "/onboarding");
    if (!needsIntro && (screen === "onboarding" || isAuth(screen)))
      history.replaceState(null, "", "/today");
  }, [path, screen, needsIntro]);
  const report = useCallback(
    (err: unknown) => {
      if (!active.current) return;
      const code = reason(err);
      if (["session", "approval", "forbidden"].includes(code)) {
        invalidateRef.current();
        return;
      }
      setFailure(code);
    },
    []
  );
  const readPlannedTasks = useCallback(() => plannedTasks(client, uid, mock), [client, uid, mock]);
  const load = useCallback(async () => {
    const seq = ++gen.current;
    const rows = {} as Tables;
    try {
      const reads = new Set(valid ? routes[screen].read : []);
      if (personal) reads.add("coach_settings");
      // An open help pause must keep stamps and setup questions off Today.
      if (screen === "today" && (process.env.NEXT_PUBLIC_TEMPO_PART_PLAY === "1" ||
          process.env.NEXT_PUBLIC_TEMPO_PART_START === "1")) reads.add("coach_settings");
      const check = pending.current;
      if (check) reads.add(check.resource);
      await Promise.all(
        [...reads, "user_preferences" as const].map(async (key) => {
          let data = key === "tasks" && plannedTaskScreens.has(screen)
            ? await readPlannedTasks()
            : await client.list(uid, key);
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
      if (rows.time_blocks && rows.tasks) {
        const finished = new Set(rows.tasks.filter(task => task.status === "done").map(task => task._id));
        rows.time_blocks = rows.time_blocks.map(block => block.taskId && finished.has(block.taskId)
          ? { ...block, status: "done" } : block);
      }
      const queue = screen === "approvals" && valid ? await client.approvals(uid) : [];
      const connection =
        screen === "integrations" && valid ? await client.connectionStatus(uid) : null;
      if (seq !== gen.current || !active.current) return;
      if (check) {
        const found = rows[check.resource].filter((row) => check.ids.includes(row._id)).length;
        setReceipt(found
          ? `Found ${found} of ${check.ids.length} records. Check them before saving again.`
          : "No matching records found. You can try saving again.");
        pending.current = null;
      }
      setSnapshot({ path, rows, queue, connection });
      setUnavailable(false);
    } catch (e) {
      if (seq === gen.current) {
        setUnavailable(true);
        report(e);
      }
    }
  }, [client, uid, screen, path, valid, personal, report, readPlannedTasks]);
  useEffect(() => {
    // Activity reconnects this effect when the same account returns.
    const code = hiddenFailure.current;
    hiddenFailure.current = undefined;
    if (code) report({ code });
    else setFailure(undefined);
    setSaved(undefined);
    setReceipt("");
    void load();
    return () => {
      gen.current++;
    };
  }, [load, report]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(undefined), 2600);
    return () => clearTimeout(timer);
  }, [saved]);
  const data = !unavailable && snapshot.path === path ? snapshot : undefined;
  const inMore = dialog === "more";
  const [counts, count] = useState<{ notifications?: number; needsYou?: number }>({});
  useEffect(() => {
    if (mock || !data || needsIntro) return;
    let live = true;
    const notifications = (!inMore && data.rows.notifications) || client.list(uid, "notifications");
    void Promise.allSettled([notifications, roomsApi({ op: "needs_you" })]).then(
      ([inbox, needs]) => {
        if (!live) return;
        count({
          notifications:
            inbox.status === "fulfilled" ? inbox.value.filter((n) => !n.readAt).length : undefined,
          needsYou:
            needs.status === "fulfilled" && Array.isArray(needs.value.items)
              ? needs.value.items.length
              : undefined,
        });
      }
    );
    return () => {
      live = false;
    };
  }, [client, uid, data, mock, needsIntro, inMore]);
  // The URL may already say /coach while its page fieldset is still loading.
  // Wait for the live slot, including the first settings read, before focusing.
  useEffect(() => {
    const slot = pageSlot.current;
    if (!focusDraft || !full || !data || !slot || busy) return;
    const focus = () => {
      const field =
        slot.querySelector<HTMLTextAreaElement>('[data-component=Composer] textarea') ??
        slot.querySelector("textarea");
      if (!field) return false;
      field.focus();
      requestFocus(false);
      return true;
    };
    if (focus()) return;
    const observer = new MutationObserver(focus);
    observer.observe(slot, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [focusDraft, full, data, busy]);
  const pref = snapshot.rows.user_preferences?.[0];
  const cal = calendar(pref?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  const called = nameOf(profile?.name, uid);
  const display = displayChoices(appearance?.value ?? pref ?? {}, displayPreferences(choices, pref));
  const theme = useZenTheme(display.theme);
  const hebrew = (hasSettingsParts || Modes || Style) && pref?.locale === "he";
  const { largeText, readingMode, reducedMotion } = display;
  const fresh = useNewLook();
  const device: Device = { largeText, readingMode, reducedMotion, plainMode };
  const keepUndo = (item: Undo) => {
    // Removing a detail record closes its editor. Its list owns the undo.
    const lists: Partial<Record<Screen, Screen>> = {
      page: "notes", daily: "notes", weekly: "notes", editor: "templates",
      goal: "goals", routine: "routines", habit: "habits", preview: "modules",
    };
    const list = lists[screen];
    const undoPath = list && item.removed && routes[list].read.includes(item.removed)
      ? routes[list].path : path;
    if (active.current)
      setUndo((prev) => [
        { ...item, path: undoPath },
        ...prev.filter((u) => u.id !== item.id && u.expiresAt > Date.now()),
      ]);
  };
  const ops = operations(client, uid, keepUndo);
  const undoable = (id: string) => undo.find((item) => item.id === id && item.expiresAt > now);
  const takeBack = (item: (typeof undo)[number]) => run(
    async () => {
      if (Date.now() >= item.expiresAt) fail("expired");
      await item.restore();
    },
    () => setUndo((prev) => prev.filter((u) => u !== item))
  );
  const reloadNeeded =
    failure && ["stale", "conflict", "missing", "expired", "unconfirmed"].includes(failure);
  // A Coach action belongs to this account even if its starting page goes away.
  // Refresh only the current route. Other screens still discard stale callbacks.
  const currentLoad = useRef(load);
  useLayoutEffect(() => {
    currentLoad.current = load;
  }, [load]);
  // Blurring a text field starts a save before the following click is delivered.
  // Keep the controls focusable and serialize those writes under the same account lock.
  const run = async (write: () => Promise<unknown>, after?: () => void, fromCoach = false) => {
    if (!data || reloadNeeded || !active.current) return;
    if (lock.current) {
      if (personal && !fromCoach) waiting.current.push(() => void run(write, after));
      return;
    }
    setReceipt("");
    const seq = gen.current;
    lock.current = true;
    setBusy(true);
    setFailure(undefined);
    setSaved(undefined);
    try {
      const out = (await write()) as { proposal?: { status?: string } } | undefined;
      if (!active.current || (!fromCoach && seq !== gen.current)) return;
      after?.();
      // The server refused, and the card says why. Then nothing was saved.
      setSaved(out?.proposal?.status !== "rejected" ? path : undefined);
      await currentLoad.current();
    } catch (e) {
      // Never replay pending changes against a rejected or uncertain snapshot.
      waiting.current.length = 0;
      if (!active.current) {
        hiddenFailure.current = reason(e);
        return;
      }
      if (!fromCoach && !personal && seq !== gen.current) return;
      if (reason(e) === "unconfirmed" && (full || panel === "open")) {
        const { resource } = e as Failure;
        const ids = reconciliationIds(e as Failure, uid);
        if (ids.length && (resource === "tasks" || resource === "notes" || resource === "templates"))
          pending.current = { resource, ids };
      }
      if (!(e instanceof ChooseTime)) report(e);
    } finally {
      lock.current = false;
      setBusy(false);
      if (active.current) waiting.current.shift()?.();
    }
  };
  const reload = () => {
    setFailure(undefined);
    if (reloadNeeded) setUnavailable(true);
    void load();
  };
  function syncDisplay(change: ReturnType<typeof readDisplay>) {
    if (mock || Appearance) return;
    saveDisplay(change);
    const root = document.documentElement;
    if (change.largeText != null) applyTextSize(root, change.largeText ? "l" : "m");
    if (change.readingMode != null) {
      if (change.readingMode) root.setAttribute("data-dyslexia", "on");
      else root.removeAttribute("data-dyslexia");
    }
    if (change.reducedMotion != null) {
      if (change.reducedMotion) root.setAttribute("data-still", "true");
      else root.removeAttribute("data-still");
    }
  }
  const view: View = {
    failure,
    reload,
    taskSaved: () => setSaved(path),
    keepUndo,
    canUndo: (id) => !failure && !!undoable(id),
    undoOne: (id) => {
      const item = undoable(id);
      if (item) void takeBack(item);
    },
    ...ops,
    ...snapshot,
    go,
    uid,
    screen,
    id,
    run,
    day: cal.date(now),
    cal,
    account,
    mock,
    exit: leave,
    client,
    readPlannedTasks,
    prefs: { ...pref, theme: display.theme },
    focus,
    setFocus,
    memoryReview,
    setMemoryReview,
    draft,
    setDraft,
    answers,
    device,
    toggle: (key) => {
      if (key === "plainMode") return setPlainMode(!plainMode);
      const change = { [key]: !device[key] };
      setChoices((prev) => ({ ...prev, ...change }));
      syncDisplay(change);
    },
    answer: (id, a) => setAnswers((prev) => ({ ...prev, [id]: a })),
    preferences: async (patch) => {
      // Two queued edits can both have rendered before the first row existed.
      const current = pref ?? (personal ? (await client.list(uid, "user_preferences"))[0] : undefined);
      if (current) await ops.update("user_preferences", current._id, patch);
      else await ops.create("user_preferences", patch);
      // Keep the sign-in screen in sync. Undo of an inherited value uses this device's fallback.
      if ("largerType" in patch || "friendlyLetters" in patch || "lessMotion" in patch) {
        const fallback = displayPreferences(choices, pref);
        syncDisplay({
          ...("largerType" in patch && { largeText: patch.largerType ?? fallback.largeText }),
          ...("friendlyLetters" in patch && { readingMode: patch.friendlyLetters ?? fallback.readingMode }),
          ...("lessMotion" in patch && { reducedMotion: patch.lessMotion ?? fallback.reducedMotion }),
        });
      }
      if (patch.theme) {
        setChoices((prev) => ({ ...prev, theme: patch.theme }));
        if (!mock && !Appearance) saveDisplay({ theme: patch.theme });
      }
    },
    refreshAccount: async () => {
      const fresh = await client.account();
      if (fresh.user.id !== uid || fresh.access?.status !== "approved") fail("session");
      setProfile(fresh.profile);
    },
  };
  const last = undo.find((item) => item.path === path && item.expiresAt > now);
  const undoButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!last || failure || busy) return;
    function undoFromKeyboard(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey ||
        event.defaultPrevented || event.repeat || event.key.toLowerCase() !== "z") return;
      if (document.querySelector('[role="dialog"]') ||
        document.activeElement?.closest("input,textarea,select,[contenteditable],[role=textbox]")) return;
      if (!undoButton.current) return;
      event.preventDefault();
      undoButton.current.click();
    }
    window.addEventListener("keydown", undoFromKeyboard);
    return () => window.removeEventListener("keydown", undoFromKeyboard);
  }, [last, failure, busy]);
  const hasUndo = !failure && !!last;
  const feedback = failure ? (
    <div id="flow-error" role="alert" className="alert">
      {failure === "validation"
        ? "Check the fields and local dates, then try again."
        : failure === "unconfirmed"
          ? "Save unconfirmed. Reload and check the record before continuing."
          : reloadNeeded
            ? "This record changed or expired. Reload to continue."
            : failure === "rate-limit"
              ? "Please wait before trying again."
              : "Couldn’t complete this request. Please retry."}
      <Button
        onClick={reload}
      >
        Reload
      </Button>
    </div>
  ) : (
    <>
      {receipt && data && <output>{receipt}</output>}
      {data && last && (
        <div className="undo sticky top-0 z-10 shrink-0" data-undo={last.removed ? "removed" : last.message.startsWith("Task ") ? "tick" : "move"}>
          <output aria-hidden="true">{fresh ? last.removed ? "Removed." : last.message + "." : <><span>{last.message}</span>. Undo available.</>}</output>
          <Button
            ref={undoButton}
            aria-keyshortcuts="Control+z Meta+z"
            disabled={busy}
            disabledReason="Saving changes…"
            onClick={() => takeBack(last)}
          >
            Undo
          </Button>
          <Button aria-label="Dismiss undo" onClick={() => setUndo(prev => prev.filter(u => u.path !== path))}>
            ×
          </Button>
        </div>
      )}
      {saved === path && !last && !personal && <output className="saved">
        {screen === "tasks" && "Task · "}<span>Saved</span>
      </output>}
    </>
  );
  return (
    <div
      onClickCapture={(event) => {
        // A second tap can land on Sign out as the phone panel disappears.
        const tap = lastClose.current;
        if (panel === "open" || !tap || !event.detail || event.timeStamp > tap.until) return;
        const { left, right, top, bottom } = tap.rect;
        if (event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      {...appearance?.attrs}
      data-tempo-flow=""
      data-screen={screen}
      data-panel={panel}
      data-covered={covered}
      style={display.style}
      data-zen-theme={theme}
      className={`tf${needsIntro ? " auth" : ""}`}
      lang={hebrew ? "he" : "en"}
      dir={hebrew ? "rtl" : "ltr"}
      data-large={device.largeText}
      data-reading={device.readingMode}
      data-plain={device.plainMode}
      data-still={device.reducedMotion}
    >
      {hasSettingsParts && (personal || screen === "integrations" || screen === "aiKeys") && <style>{`
        .tf[data-tempo-flow] [data-preferences] { display:grid; gap:1rem; min-inline-size:0; overflow-wrap:anywhere; }
        .tf[data-tempo-flow] [data-preferences]:empty { display:none; }
        .tf[data-tempo-flow] [data-preferences] main { display:block; height:auto; }
        .tf[data-tempo-flow] :is([data-preferences],.who) :is(button,a,summary,select,label,input:not([type=checkbox])) {
          min-block-size:44px; min-inline-size:44px; max-inline-size:100%; white-space:normal;
        }
        .tf[data-tempo-flow] [data-preferences] :is(a,label) { display:flex; align-items:center; flex-wrap:wrap; gap:.5rem; }
        .tf[data-tempo-flow] :is([data-preferences],.who) :focus-visible { outline:3px solid var(--tp-accent, currentColor); outline-offset:2px; }
      `}</style>}
      <AnswerFeedback key={path} go={go} />
      {Feedback && !mock && <Suspense fallback={null}><Feedback key={uid} uid={uid} page={screen} requested={feedbackRequested && !dialog} onOpen={() => requestFeedback(false)} /></Suspense>}
      <a className="skip" href="#flow-content">
        Skip to content
      </a>
      {!needsIntro && <Rail {...nav} counts={counts} find={() => open("find")} />}
      {/* Overlapping phone panes have no resize target. A hidden separator still captures pointerdown. */}
      <ResizablePanelGroup className="workspace-panes" disabled={narrow || panel !== "open"}>
        <ResizablePanel id="workspace-page" minSize="43%">
          <main>
            <TopBar
              name={profile?.name ?? ""}
              counts={counts}
              intro={needsIntro}
              waiting={!!(counts.notifications || counts.needsYou)}
              more={needsIntro ? undefined : more}
              find={needsIntro ? undefined : () => open("find")}
              mock={mock}
              go={go}
              exit={leave}
            />
            {Modes && data && valid && !needsIntro && (
              <Suspense fallback={null}>
                <Modes view={view} coach={coach} more={more} find={() => open("find")}
                  narrow={narrow} locked={busy || !!reloadNeeded} />
              </Suspense>
            )}
            <div
              key={path}
              className="content"
              tabIndex={-1}
              id="flow-content"
              aria-describedby={failure ? "flow-error" : undefined}
            >
              {needsIntro && <Mascot />}
              <PageTitle screen={screen} day={cal.date(now)} hebrew={!!hebrew} hour={Number(cal.time(now).slice(0, 2))} name={called} />
              <output className="sr-only" aria-live="polite" aria-atomic="true">
                {last && !busy && !failure && <span key={last.expiresAt}>{last.message}. Undo available.</span>}
              </output>
              {!covered && !hasUndo && feedback}
              {stopAnswer && !full && !visible && (
                <div className="line">
                  <output>Waiting for Coach…</output>
                  <Button onClick={stopAnswer}>Stop</Button>
                </div>
              )}
              {data || full ? (
                <Context.Provider value={view}>
                  <Drafts.Provider value={drafts}>
                    {process.env.NEXT_PUBLIC_TEMPO_PART_WELCOME === "1" && valid && !needsIntro &&
                      (screen !== "today" || process.env.NEXT_PUBLIC_TEMPO_PART_START !== "1" ||
                        new URLSearchParams(location.search).get("tour") === "1") && <WelcomeDoor busy={busy} today={screen === "today"} />}
                    {/* More and Find also portal here. A pending page read only locks Coach. */}
                    <fieldset key={path} disabled={(busy && !personal) || !!reloadNeeded} aria-busy={!data || busy}>
                      {hasSettingsParts && valid && screen === "settings" && <WorkspaceSettings local={local} />}
                      {!valid ? (
                        <Missing />
                      ) : needsIntro ? (
                        <Onboarding />
                      ) : full ? (
                        <div ref={pageSlot} />
                      ) : screen === "command" ? (
                        <Directory choose={choose} />
                      ) : Knowledge && domains ? (
                        <Knowledge store={domains}>
                          <Content screen={screen} {...(Style && { writingTools: <Style /> })} />
                        </Knowledge>
                      ) : (
                        <Content screen={screen} {...(Style && { writingTools: <Style /> })} />
                      )}
                    </fieldset>
                  </Drafts.Provider>
                </Context.Provider>
              ) : (
                !failure && <output>Loading…</output>
              )}
            </div>
            {!covered && !full && hasUndo && feedback}
          </main>
        </ResizablePanel>
        {host && <ResizableHandle aria-label="Resize coach" />}
        {host && (
          <ResizablePanel id="workspace-coach" defaultSize="39%" minSize="32%" maxSize="55%">
            <aside
              aria-label="Coach panel"
              className="side-coach"
              onKeyDown={(event) => {
                if (
                  !full &&
                  event.key === "Escape" &&
                  !event.defaultPrevented &&
                  !document.querySelector('[role="dialog"], [role="listbox"]')
                )
                  close();
              }}
            >
              <div className="line">
                <h2 className="grow">Coach</h2>
                <Button className="quiet-button" id="coach-close" onClick={(event) => {
                  if (covered && lastClose.current) return;
                  if (covered)
                    lastClose.current = { rect: event.currentTarget.getBoundingClientRect(), until: event.timeStamp + 400 };
                  close();
                }}>
                  Close coach
                </Button>
              </div>
              {covered && !full && feedback}
              <fieldset disabled={!data || busy || !!reloadNeeded}>
                <div ref={sideSlot} />
                {createPortal(
                  <Activity mode={full || panel === "open" ? "visible" : "hidden"}>
                    <Drafts.Provider value={drafts}>
                      {!data && (
                        <output>
                          {failure ? "Page unavailable." : "Loading the page…"} Your draft is here.
                          You can read it while editing and saving are paused.
                        </output>
                      )}
                      <CoachSession.Provider value={{
                        undo: full && hasUndo ? feedback : null,
                        pending(stop) {
                          stopRef.current = stop;
                          setStopAnswer(() => stop);
                        },
                        completed(success) {
                          if (!host.isConnected)
                            setCoachNotice(success ? "Coach answered" : "Coach could not answer");
                          return host.isConnected;
                        },
                      }}>
                        {brief && <p>{brief}</p>}
                        <CoachContent
                          view={{ ...view, run: (write, after) => run(write, after, true) }}
                          available={!!data}
                        />
                      </CoachSession.Provider>
                    </Drafts.Provider>
                  </Activity>,
                  host
                )}
              </fieldset>
            </aside>
          </ResizablePanel>
        )}
      </ResizablePanelGroup>
      {Tavi && !mock && !needsIntro && !account.access?.isAgent && <Suspense fallback={null}><Tavi key={uid} uid={uid} lang={hebrew ? "he" : "en"} still={device.reducedMotion} go={go} /></Suspense>}
      {!needsIntro && <Dock {...nav} />}
      {dialog && (
        <Suspense fallback={<output>Loading…</output>}>
          <Find
            key={dialog}
            list={entries(mock, !!account.access?.isAdmin)}
            workspace={{ client, uid, go }}
            email={account.user.email}
            mailbox={dialog === "mailbox"}
            choose={choose}
            narrow={narrow}
            more={dialog === "more"}
            current={screen}
            counts={counts}
            close={close}
          />
        </Suspense>
      )}
    </div>
  );
}

// Keep the coach mounted across page loads. Its settings are independent of the page's read list.
function CoachContent({ view, available }: { view: View; available: boolean }) {
  const { client, uid, rows } = view;
  const [settings, set] = useState<Tables["coach_settings"]>();
  const [failed, failRead] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    const read =
      rows.coach_settings && !attempt
        ? Promise.resolve(rows.coach_settings)
        : client.list(uid, "coach_settings");
    read.then(
      (result) => {
        if (current) {
          set(result);
          failRead(false);
        }
      },
      () => {
        if (current) failRead(true);
      }
    );
    return () => {
      current = false;
    };
  }, [client, uid, rows, attempt]);
  return (
    <>
      {failed && <Button onClick={() => retry((n) => n + 1)}>Retry loading coach settings</Button>}
      {!settings && !failed && <output>Loading…</output>}
      {settings && (
        <Context.Provider
          value={{
            ...view,
            id: view.screen === "coach" ? view.id : "",
            screen: "coach",
            rows: { ...rows, coach_settings: settings },
          }}
        >
          <fieldset disabled={!available || failed}>
            <Content screen="coach" />
          </fieldset>
        </Context.Provider>
      )}
    </>
  );
}
