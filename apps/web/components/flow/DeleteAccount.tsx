import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button as ButtonPart } from "@/components/ui/button";
import type { Gone } from "@/lib/access/client";
import { announceGone, forgetPerson, ownAccount, someoneElse, stopMessages } from "@/lib/access/gone";
import { type FailureCode, reason } from "@/lib/insforge/flow/contract";
import { Brand, useZenTheme } from "./Zen";
import { Button, useFlow } from "./ui";

/** Refusals. Here nothing was deleted, and that is sure. */
const refusals: Partial<Record<FailureCode, string>> = {
  forbidden: "Only the admin can delete this account. Nothing was deleted.",
  conflict: "This is the only admin account, so it can’t be deleted. Nothing was deleted.",
};
const answers = {
  here: "That didn’t go through. The account is still here. You can try again.",
  unsure: "We couldn’t confirm this yet. The account may be gone already. Try again to find out.",
} as const;

/** One question with two answers. The first one, that changes nothing, has the focus. */
function Question({
  opener,
  title,
  keep,
  go,
  ask,
  done,
  children,
}: {
  opener: ReactNode;
  title: string;
  keep: string;
  go: string;
  ask: () => Promise<Gone>;
  done: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; again: boolean }>();
  async function run() {
    if (busy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const state = await ask();
      if (state === "deleted") {
        setOpen(false);
        done();
      } else setProblem({ text: answers[state], again: true });
    } catch (error) {
      const refusal = refusals[reason(error)];
      setProblem({ text: refusal ?? "We couldn’t reach Tempo. Nothing was deleted. You can try again.", again: !refusal });
    }
    setBusy(false);
  }
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // While it runs there is nothing to change your mind about.
        if (busy) return;
        setProblem(undefined);
        setOpen(next);
      }}
    >
      <AlertDialogTrigger asChild>{opener}</AlertDialogTrigger>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="flex flex-col gap-3 text-start">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild className="flex flex-col gap-3 text-base text-foreground">
            <div>{children}</div>
          </AlertDialogDescription>
        </div>
        <div aria-live="assertive">{problem && <p className="alert">{problem.text}</p>}</div>
        <AlertDialogFooter className="flex-col sm:flex-row sm:flex-wrap">
          <AlertDialogCancel size="touch" aria-disabled={busy}>
            {problem?.again ? "Close" : keep}
          </AlertDialogCancel>
          {(!problem || problem.again) && (
            // It stays reachable while it runs, so the focus is never lost.
            <ButtonPart type="button" variant="destructive" size="touch" aria-disabled={busy} onClick={run}>
              {busy ? "Deleting…" : problem ? "Try again" : go}
            </ButtonPart>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** On Settings, Privacy. Practice has no account of its own. */
export function DeleteAccount() {
  const { mock, uid } = useFlow();
  // It remembers its first try, so a second one can find out how that ended.
  const [ask] = useState(ownAccount);
  if (mock) return null;
  return (
    <section aria-labelledby="delete-account">
      <h2 id="delete-account">Delete my account</h2>
      <p>This removes your account and everything in it, for good.</p>
      <Question
        opener={<Button>Delete my account</Button>}
        title="Delete your account?"
        keep="Keep my account"
        go="Delete my account"
        ask={ask}
        done={() => announceGone(uid)}
      >
        <p>
          Everything you have in Tempo goes: your tasks, habits, pages, chats, files, reminders, memories and settings.
          It can’t be brought back.
        </p>
        <p>To keep a copy of your memories, go to Settings, then Memory, and press Export Markdown first.</p>
      </Question>
    </section>
  );
}

/** On the admin's screen, beside one person or the agent account. */
export function DeletePerson({
  id,
  email,
  busy,
  done,
}: { id: string; email: string; busy: boolean; done: () => Promise<void> }) {
  return (
    <Question
      opener={
        <Button disabled={busy} aria-label={`Delete ${email}`}>
          Delete
        </Button>
      }
      title="Delete this account?"
      keep="Keep the account"
      go="Delete the account"
      ask={someoneElse(id)}
      done={() => {
        void done().then(() => document.getElementById("access-people")?.focus());
      }}
    >
      <p>
        <bdi dir="ltr" className="access-email">
          {email}
        </bdi>
      </p>
      <p>
        Everything in this account goes: tasks, habits, pages, chats, files, reminders, memories and settings. It can’t be
        brought back.
      </p>
      <p>The address can stay on your list. If it still says Approved there, this person can sign up again and get in.</p>
    </Question>
  );
}

/** The last page. By now the Workspace is gone, so nothing writes a draft after this. */
export function AccountDeleted() {
  const theme = useZenTheme();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    forgetPerson();
    void stopMessages();
    title.current?.focus();
  }, []);
  return (
    <div data-tempo-flow="" data-zen-theme={theme} className="tf auth" lang="en" dir="ltr">
      <main>
        <Brand />
        <h1 ref={title} tabIndex={-1} className="display">
          Your account is deleted.
        </h1>
        <p>Everything in it is gone, and you are signed out.</p>
        {/* A new page load, so nothing stays in this tab's memory either. Everyone who is signed out starts there. */}
        <a href="/sign-in">Back to the start</a>
      </main>
    </div>
  );
}
