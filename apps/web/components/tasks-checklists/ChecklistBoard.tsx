"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { useRemoveTask } from "@/lib/data/tasks/use-remove-task";
import {
  addStep,
  progress,
  removeStep,
  renameStep,
  toggleStep,
  type ChecklistStep,
  undoFeedback,
} from "./checklistOps";

type RemovedTask = { taskId: Id<"tasks">; undoUntilMs: number };

type OpenTask = Pick<Doc<"tasks">, "_id" | "title" | "status"> & { checklist?: ChecklistStep[] };

export function ChecklistBoard() {
  const he = useLocale().lang === "he";
  const failed = he ? "השינוי לא נשמר. כדאי לנסות שוב." : "Change not saved. Please try again.";
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const profile = useQuery(api.users.getProfile, isAuthenticated ? {} : "skip");
  const hasConvexUser = profile != null;
  const tasks = useQuery(api.tasks.list, isAuthenticated && hasConvexUser ? {} : "skip");
  const updateTask = useMutation(api.tasks.update);
  const removeTask = useRemoveTask();
  const restoreTask = useMutation(api.tasks.restore);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [removed, setRemoved] = useState<RemovedTask | null>(null);
  const [restoring, setRestoring] = useState<RemovedTask | null>(null);
  // A later deletion owns its own deadline, even while a previous restore is pending.
  const undoInFlight = useRef<RemovedTask | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!removed) return;
    const remaining = removed.undoUntilMs - Date.now();
    if (remaining <= 0) {
      setRemoved(null);
      return;
    }
    const timeout = window.setTimeout(
      () => setRemoved((current) => (current === removed ? null : current)),
      remaining
    );
    return () => window.clearTimeout(timeout);
  }, [removed]);

  const openTasks = useMemo(
    () => (tasks ?? []).filter((task) => task.status === "todo" || task.status === "in_progress"),
    [tasks]
  );
  const withSteps = openTasks.filter((task) => (task.checklist?.length ?? 0) > 0);
  const withoutSteps = openTasks.filter((task) => (task.checklist?.length ?? 0) === 0);
  const isLoading =
    isAuthLoading ||
    (isAuthenticated && (profile === undefined || (hasConvexUser && tasks === undefined)));

  async function saveChecklist(task: OpenTask, checklist: ChecklistStep[]) {
    setPendingTaskId(task._id);
    setFeedback("");
    try {
      await updateTask({ taskId: task._id, checklist });
      return true;
    } catch {
      setFeedback(failed);
      return false;
    } finally {
      setPendingTaskId(null);
    }
  }

  async function handleDelete(taskId: Id<"tasks">) {
    setPendingTaskId(taskId);
    setFeedback("");
    try {
      const result = await removeTask({ taskId });
      undoInFlight.current = null;
      setRemoved({ taskId, undoUntilMs: result.undoUntilMs });
    } catch {
      setFeedback(failed);
    } finally {
      setPendingTaskId(null);
    }
  }

  async function handleUndo() {
    if (!removed || undoInFlight.current === removed || Date.now() >= removed.undoUntilMs) return;
    undoInFlight.current = removed;
    setRestoring(removed);
    setFeedback("");
    try {
      const result = await restoreTask({ taskId: removed.taskId });
      if (undoInFlight.current !== removed) return;
      setRemoved((current) => (current === removed ? null : current));
      setFeedback(
        he ? (result.success ? "המשימה שוחזרה." : "חלף הזמן לביטול המחיקה.") : undoFeedback(result)
      );
    } catch {
      if (undoInFlight.current === removed) setFeedback(failed);
    } finally {
      if (undoInFlight.current === removed) undoInFlight.current = null;
      setRestoring((current) => (current === removed ? null : current));
    }
  }

  const sections = [
    {
      id: "checklists-with-steps",
      title: he ? "הרשימות שלך" : "Your checklists",
      items: withSteps,
    },
    {
      id: "tasks-without-steps",
      title: he ? "הוספת שלבים למשימה" : "Add steps to a task",
      items: withoutSteps,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 md:px-0">
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <p className="tp-eyebrow">{he ? "משימות" : "Tasks"}</p>
          <h1 className="tp-pagehead__title">{he ? "רשימות לביצוע" : "Checklists"}</h1>
          <p className="tp-pagehead__sub">
            {he
              ? "אפשר להתחיל בשלב קטן אחד ולסמן אותו בסיום."
              : "Start with one small step. Check it off when you’re ready."}
          </p>
        </div>
      </header>
      <output className="block text-sm empty:hidden">
        {feedback}
        {removed && (
          <span className="flex items-center gap-3">
            {he ? "המשימה נמחקה." : "Task removed."}
            <Button
              variant="link"
              className="min-h-11"
              disabled={restoring === removed}
              onClick={handleUndo}
            >
              {he ? "ביטול" : "Undo"}
            </Button>
          </span>
        )}
        {isLoading && (he ? "הרשימות בטעינה…" : "Loading checklists…")}
      </output>
      {!isLoading && openTasks.length === 0 && (
        <div className="tp-card space-y-3">
          <h2 className="text-xl font-semibold">{he ? "אין עדיין רשימות" : "No checklists yet"}</h2>
          <p className="text-muted-foreground">
            {he
              ? "כאן יוצגו משימות פתוחות שאפשר לחלק לשלבים."
              : "Open tasks appear here so you can break them into steps."}
          </p>
          <Button asChild className="min-h-11">
            <Link href="/tasks">{he ? "למשימות" : "Go to tasks"}</Link>
          </Button>
        </div>
      )}
      {sections.map(
        ({ id, title, items }) =>
          items.length > 0 && (
            <section key={id} aria-labelledby={id} className="space-y-3">
              <h2 id={id} className="flex items-center gap-3 text-xl font-semibold">
                {title}
                <span className="rounded-full bg-muted px-3 py-1 text-sm">{items.length}</span>
              </h2>
              <ul className="grid items-start gap-4 xl:grid-cols-2">
                {items.map((task) => (
                  <TaskChecklistCard
                    key={task._id}
                    task={task}
                    disabled={pendingTaskId !== null}
                    onSave={(checklist) => saveChecklist(task, checklist)}
                    onDelete={() => handleDelete(task._id)}
                  />
                ))}
              </ul>
            </section>
          )
      )}
    </div>
  );
}

function TaskChecklistCard({
  task,
  disabled,
  onSave,
  onDelete,
}: {
  task: OpenTask;
  disabled: boolean;
  onSave: (steps: ChecklistStep[]) => Promise<boolean>;
  onDelete: () => Promise<void>;
}) {
  const he = useLocale().lang === "he";
  const steps = task.checklist ?? [];
  const tally = progress(steps);
  const [newStep, setNewStep] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  function submitNewStep(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = addStep(steps, newStep, crypto.randomUUID());
    if (next.length === steps.length) return;
    void onSave(next).then((saved) => {
      if (saved) setNewStep("");
    });
  }

  function submitRename(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const next = renameStep(steps, id, editingText);
    if (next.find((step) => step.id === id)?.text === steps.find((step) => step.id === id)?.text) {
      return;
    }
    void onSave(next).then((saved) => {
      if (saved) setEditingId(null);
    });
  }

  return (
    <li className="tp-card min-w-0 wrap-anywhere">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-foreground">
            <bdi>{task.title}</bdi>
          </h3>
          {tally.total > 0 && (
            <p aria-live="polite" className="mt-1 text-sm text-muted-foreground">
              {he
                ? `${tally.completed} מתוך ${tally.total} שלבים`
                : `${tally.completed} of ${tally.total} steps`}
            </p>
          )}
        </div>
        <Button
          type="button"
          className="min-h-11 px-2 text-muted-foreground"
          variant="ghost"
          aria-label={he ? `מחיקת ${task.title}` : `Delete task ${task.title}`}
          disabled={disabled}
          onClick={onDelete}
        >
          {he ? "מחיקת משימה" : "Delete task"}
        </Button>
      </div>

      {steps.length > 0 && (
        <progress
          className="mb-3 block h-2 w-full accent-primary"
          aria-label={he ? `התקדמות במשימה ${task.title}` : `Progress on ${task.title}`}
          value={tally.completed}
          max={tally.total}
        />
      )}
      {steps.length > 0 && (
        <ul
          className="mb-4 space-y-2"
          aria-label={he ? `שלבים עבור ${task.title}` : `${task.title} steps`}
        >
          {steps.map((step) => (
            <li
              key={step.id}
              className="flex flex-wrap items-center gap-x-2 rounded-xl bg-surface-sunken px-2 py-1"
            >
              <label className="grid size-11 shrink-0 place-items-center">
                <input
                  type="checkbox"
                  checked={step.completed}
                  disabled={disabled}
                  aria-label={
                    he
                      ? `${step.completed ? "ביטול סימון" : "סימון"} ${step.text}`
                      : `Mark ${step.text} ${step.completed ? "not complete" : "complete"}`
                  }
                  onChange={() => void onSave(toggleStep(steps, step.id))}
                  className="h-5 w-5 rounded border-border text-primary"
                />
              </label>
              {editingId === step.id ? (
                <form
                  className="flex min-w-0 flex-1 gap-2"
                  onSubmit={(event) => submitRename(event, step.id)}
                >
                  <input
                    aria-label={he ? `שינוי שם של ${step.text}` : `Rename ${step.text}`}
                    disabled={disabled}
                    value={editingText}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setEditingId(null);
                    }}
                    onChange={(event) => setEditingText(event.target.value)}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3"
                  />
                  <Button
                    type="submit"
                    className="min-h-11"
                    disabled={disabled || !editingText.trim()}
                  >
                    {he ? "שמירה" : "Save"}
                  </Button>
                </form>
              ) : (
                <>
                  <span
                    className={`min-w-0 flex-1 basis-28 ${step.completed ? "text-muted-foreground line-through" : ""}`}
                  >
                    {step.text}
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setEditingId(step.id);
                      setEditingText(step.text);
                    }}
                    className="min-h-11 px-2 text-sm font-medium text-primary"
                  >
                    {he ? "שינוי שם" : "Rename"}
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void onSave(removeStep(steps, step.id))}
                    className="min-h-11 px-2 text-sm font-medium text-destructive"
                  >
                    {he ? "הסרה" : "Remove"}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={submitNewStep}>
        <label className="sr-only" htmlFor={`new-step-${task._id}`}>
          {he ? `הוספת שלב עבור ${task.title}` : `Add a step to ${task.title}`}
        </label>
        <input
          id={`new-step-${task._id}`}
          value={newStep}
          disabled={disabled}
          onChange={(event) => setNewStep(event.target.value)}
          placeholder={he ? "מה השלב הקטן הבא?" : "What is the next small step?"}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-foreground"
        />
        <Button type="submit" className="min-h-11" disabled={disabled || !newStep.trim()}>
          {he ? "הוספת שלב" : "Add step"}
        </Button>
      </form>
    </li>
  );
}
