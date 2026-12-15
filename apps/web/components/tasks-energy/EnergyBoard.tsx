"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BatteryLow, BatteryMedium, BatteryFull } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { UNDO_WINDOW_MS } from "@/convex/lib/softDelete";
import { cn } from "@/lib/utils";
import { type Energy, groupByEnergy } from "./groupByEnergy";

const levels = ["low", "medium", "high"] as const;
const icons = { low: BatteryLow, medium: BatteryMedium, high: BatteryFull };

type EnergyItem = Pick<Doc<"tasks">, "_id" | "title" | "status" | "priority" | "energy" | "dueAt">;

const allowLocalTaskViews =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS === "1";

type RemovedTask = {
  taskId: Id<"tasks">;
  expiresAt: number;
  undoUntilMs: number;
};

// Some browsers pause performance.now() during system sleep. The existing dynamic
// health route provides an uncached HTTP Date independent of device clock changes.
async function readServerTime(): Promise<number> {
  const response = await fetch("/api/health", {
    method: "HEAD",
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(5000),
  });
  const serverTime = Date.parse(response.headers.get("Date") ?? "");
  if (!response.ok || !Number.isFinite(serverTime)) throw new Error("Cannot verify Undo time");
  return serverTime;
}

async function withinUndoWindow(notice: RemovedTask): Promise<boolean> {
  if (performance.now() >= notice.expiresAt) return false;
  const serverTime = await readServerTime();
  // HTTP dates have whole-second precision. Use the upper bound of that second.
  return serverTime + 999 < notice.undoUntilMs && performance.now() < notice.expiresAt;
}

function isEnergy(value: string | null): value is Energy {
  return value === "low" || value === "medium" || value === "high";
}

export function EnergyBoard() {
  const { isAuthenticated } = useConvexAuth();
  // tasks.list requires an app user. getProfile is non-throwing while that row is
  // being created, so wait for it before subscribing to the protected query.
  const profile = useQuery(api.users.getProfile, isAuthenticated ? {} : "skip");
  const tasks = useQuery(api.tasks.list, isAuthenticated && profile ? {} : "skip");
  const updateTask = useMutation(api.tasks.update);
  const toggleCompletion = useMutation(api.tasks.toggleCompletion);
  const removeTask = useMutation(api.tasks.remove);
  const restoreTask = useMutation(api.tasks.restore);
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const now = searchParams.get("now");
  const selectedEnergy = isEnergy(now) ? now : null;
  const { lang } = useLocale();
  const he = lang === "he";
  const labels = he
    ? { low: "אנרגיה נמוכה", medium: "אנרגיה בינונית", high: "אנרגיה גבוהה" }
    : { low: "Low energy", medium: "Medium energy", high: "High energy" };
  const [clockError, setClockError] = useState(false);
  const [error, setError] = useState(false);
  const [removed, setRemoved] = useState<RemovedTask | null>(null);
  const [restoring, setRestoring] = useState<RemovedTask | null>(null);
  // A later deletion owns its own deadline, even while a previous restore is pending.
  const lastDelete = useRef(0);
  const latestRemoval = useRef<RemovedTask | null>(null);
  const undoInFlight = useRef<RemovedTask | null>(null);
  async function run(action: () => Promise<unknown>) {
    setError(false);
    try {
      await action();
    } catch {
      setError(true);
    }
  }

  const dismiss = useCallback((notice: RemovedTask) => {
    // Invalidate pending checks synchronously, including a click racing a wake check.
    if (latestRemoval.current !== notice) return;
    latestRemoval.current = null;
    setRemoved((current) => (current === notice ? null : current));
  }, []);

  useEffect(() => {
    if (!removed) return;
    const timeout = window.setTimeout(
      () => dismiss(removed),
      Math.max(0, Math.ceil(removed.expiresAt - performance.now()))
    );
    const recheck = () => {
      if (document.hidden) return;
      void withinUndoWindow(removed).then((valid) => {
        if (!valid) dismiss(removed);
      }).catch(() => {
        // Offline on wake. Undo must still verify the deadline before restoring.
      });
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("pageshow", recheck);
    window.addEventListener("focus", recheck);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("pageshow", recheck);
      window.removeEventListener("focus", recheck);
    };
  }, [removed, dismiss]);

  const groups = useMemo(() => groupByEnergy<EnergyItem>(tasks ?? []), [tasks]);

  const chooseEnergy = (energy: Energy) => {
    const next = new URLSearchParams(searchParams.toString());
    if (selectedEnergy === energy) next.delete("now");
    else next.set("now", energy);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const handleRemove = async (taskId: Id<"tasks">) => {
    const sentAt = performance.now();
    const { undoUntilMs } = await removeTask({ taskId });
    const receivedAt = performance.now();
    const sequence = ++lastDelete.current;
    setClockError(false);
    latestRemoval.current = null;
    setRemoved(null);
    // The server starts the window at commit. A slow outbound request does not
    // consume it, but time between commit and acknowledgement does.
    let expiresAt = receivedAt + UNDO_WINDOW_MS;
    try {
      const serverTime = await readServerTime();
      const now = performance.now();
      const age = serverTime - (undoUntilMs - UNDO_WINDOW_MS);
      if (age > now - sentAt || age < -999) {
        // The two services disagree or the device slept while deleting. Never
        // silently drop the notice based on an implausible initial sample.
        throw new Error("Cannot establish deletion time");
      }
      expiresAt = Math.min(expiresAt, now + undoUntilMs - serverTime);
    } catch {
      if (sequence === lastDelete.current) setClockError(true);
    }
    if (sequence !== lastDelete.current || performance.now() >= expiresAt) return;
    latestRemoval.current = { taskId, undoUntilMs, expiresAt };
    setRemoved(latestRemoval.current);
  };

  async function handleUndo() {
    if (!removed || undoInFlight.current === removed) return;
    // A throttled tab can deliver the click before the expiry callback.
    if (performance.now() >= removed.expiresAt) {
      dismiss(removed);
      return;
    }
    undoInFlight.current = removed;
    setRestoring(removed);
    setError(false);
    try {
      if (!(await withinUndoWindow(removed))) {
        dismiss(removed);
        return;
      }
      if (latestRemoval.current !== removed) return;
      const result = await restoreTask({ taskId: removed.taskId });
      dismiss(removed);
      if (!result.success) setError(true);
    } catch {
      setError(true);
    } finally {
      if (undoInFlight.current === removed) undoInFlight.current = null;
      setRestoring((current) => (current === removed ? null : current));
    }
  }

  const loading = !allowLocalTaskViews && tasks === undefined;
  const order = selectedEnergy
    ? [selectedEnergy, ...levels.filter((level) => level !== selectedEnergy)]
    : levels;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 md:px-0">
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <p className="tp-eyebrow">{he ? "משימות" : "Tasks"}</p>
          <h1 className="tp-pagehead__title">{he ? "אנרגיה" : "Energy"}</h1>
          <p className="tp-pagehead__sub">
            {he
              ? "כמה אנרגיה יש לך עכשיו? המשימות המתאימות יופיעו קודם."
              : "How much energy do you have right now? Pick a level to see matching tasks first."}
          </p>
        </div>
      </header>

      <fieldset aria-label={he ? "רמת אנרגיה" : "Energy level"} className="grid grid-cols-3 gap-2">
        {levels.map((energy) => {
          const Icon = icons[energy];
          return (
            <Button
              key={energy}
              type="button"
              className="h-auto min-h-11 flex-col whitespace-normal rounded-xl px-1 sm:flex-row"
              variant={selectedEnergy === energy ? "default" : "outline"}
              aria-pressed={selectedEnergy === energy}
              onClick={() => chooseEnergy(energy)}
            >
              <Icon aria-hidden="true" />
              {labels[energy]}
            </Button>
          );
        })}
      </fieldset>

      {clockError && removed && (
        <p role="alert">
          {he ? "לא ניתן לאמת כמה זמן נותר לביטול." : "Could not verify how much time is left to undo."}
        </p>
      )}
      {error && (
        <p role="alert">
          {he ? "השינוי לא נשמר. כדאי לנסות שוב." : "Change not saved. Please try again."}
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-3">
        {order.map((energy) => (
          <section
            key={energy}
            aria-labelledby={`${energy}-energy-heading`}
            className={cn("tp-card min-w-0", selectedEnergy === energy && "ring-2 ring-primary")}
          >
            <div className="tp-card__head">
              <h2 id={`${energy}-energy-heading`} className="flex-1 font-semibold">
                {labels[energy]}
              </h2>
              {!loading && (
                <span className="rounded-full bg-muted px-3 py-1 text-sm">
                  {groups[energy].length}
                </span>
              )}
            </div>
            {loading ? (
              <p className="text-sm text-muted-foreground">
                {he ? "המשימות בטעינה…" : "Loading tasks..."}
              </p>
            ) : groups[energy].length === 0 ? (
              <p className="rounded-xl bg-muted p-4 text-center text-sm text-muted-foreground">
                {he ? "אין כאן משימות כרגע" : "Nothing here right now"}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {groups[energy].map(({ _id: taskId, title }) => (
                  <li key={taskId} className="space-y-2 py-2">
                    <label className="flex min-h-11 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={false}
                        className="size-5 shrink-0 accent-primary"
                        aria-label={he ? `סימון ${title} כמשימה שהושלמה` : `Mark ${title} complete`}
                        onChange={() => void run(() => toggleCompletion({ taskId }))}
                      />
                      <bdi className="font-medium wrap-anywhere">{title}</bdi>
                    </label>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <select
                        aria-label={he ? `אנרגיה עבור ${title}` : `Energy for ${title}`}
                        value={energy}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (isEnergy(value))
                            void run(() => updateTask({ taskId, energy: value }));
                        }}
                        className="h-11 max-w-full rounded-lg border bg-background px-2 text-sm"
                      >
                        {levels.map((level) => (
                          <option key={level} value={level}>
                            {labels[level]}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 px-2 text-muted-foreground"
                        aria-label={he ? `מחיקת ${title}` : `Delete ${title}`}
                        onClick={() => void run(() => handleRemove(taskId))}
                      >
                        {he ? "מחיקה" : "Delete"}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      {removed && (
        <output className="sticky bottom-24 mx-auto flex w-fit items-center gap-2 rounded-xl border bg-card px-4 shadow-lg">
          {he ? "המשימה נמחקה." : "Task removed."}
          <Button
            type="button"
            className="min-h-11"
            variant="link"
            disabled={restoring === removed}
            onClick={handleUndo}
          >
            {he ? "ביטול" : "Undo"}
          </Button>
        </output>
      )}
    </div>
  );
}
