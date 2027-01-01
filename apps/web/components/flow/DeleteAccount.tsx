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
import { announceGone, type Deletion, forgetPerson, ownAccount, someoneElse, stopMessages } from "@/lib/access/gone";
import { type FailureCode, reason } from "@/lib/insforge/flow/contract";
import { Brand, useZenTheme } from "./Zen";
import { Button, useFlow } from "./ui";

/** Refusals before a request left. They speak of this try only: another tab can have deleted the account already. */
const refusals: Partial<Record<FailureCode, string>> = {
  forbidden: "Only the admin can delete this account. This request was not sent.",
  conflict: "This is the only admin account, so it can’t be deleted. This request was not sent.",
};
const unsure = "We could not confirm it yet. The account may be gone already.";
const here = "The account is still here at this moment. It can take a little longer. You can look again, or delete again.";

const switched = "You are signed in with another account now. Nothing was deleted by this.";

/** What stands under the question. `end`: there is nothing left to try. */
type Said = { text: string; end?: boolean };
/** One try, to delete or to look. It takes the older sentence away first. True when the account is gone. */
export async function attempt(op: Deletion, how: () => Promise<Gone>, expired: string, show: (said: Said) => void) {
  show({ text: "" });
  try {
    const state = await how();
    if (state === "deleted") return true;
    show({ text: state === "here" ? here : state === "expired" ? expired : state === "switched" ? switched : unsure });
  } catch (error) {
    // Only a try that sent nothing throws. To be sure, the one bit has the last word.
    const refusal = refusals[reason(error)];
    if (op.open()) show({ text: unsure });
    else show({ text: refusal ?? "We couldn’t reach Tempo. This request was not sent.", end: !!refusal });
  }
  return false;
}

/** One question with two answers. The first one, that changes nothing, has the focus. */
function Question({
  opener,
  title,
  keep,
  go,
  ask,
  expired,
  done,
  children,
}: {
  opener: ReactNode;
  title: string;
  keep: string;
  go: string;
  ask: Deletion;
  /** What to do when this browser may not look any more. */
  expired: string;
  done: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"look" | "send">();
  const [said, say] = useState<Said>({ text: "" });
  const sent = open && ask.open();
  async function run(what: "look" | "send") {
    if (busy) return;
    setBusy(what);
    const gone = await attempt(ask, what === "look" ? ask : ask.again, expired, say);
    setBusy(undefined);
    if (!gone) return;
    setOpen(false);
    done();
  }
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // While it runs there is nothing to change your mind about.
        if (busy) return;
        // A request that left goes on here, also on a screen that was drawn anew.
        say({ text: ask.open() ? (ask.canLook() ? unsure : expired) : "" });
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
        <div aria-live="assertive">{said.text && <p className="alert">{said.text}</p>}</div>
        <AlertDialogFooter className="flex-col sm:flex-row sm:flex-wrap">
          <AlertDialogCancel size="touch" aria-disabled={!!busy}>
            {sent || said.end ? "Close" : keep}
          </AlertDialogCancel>
          {/* They stay reachable while one runs, so the focus is never lost. */}
          {sent && busy !== "send" && (busy || ask.canLook()) && (
            <ButtonPart type="button" size="touch" aria-disabled={!!busy} onClick={() => run("look")}>
              {busy ? "Looking…" : "Look again"}
            </ButtonPart>
          )}
          {!said.end && (
            <ButtonPart
              key="send"
              type="button"
              variant="destructive"
              size="touch"
              aria-disabled={!!busy}
              onClick={() => run("send")}
            >
              {busy === "send" ? "Deleting…" : sent ? "Delete again" : go}
            </ButtonPart>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const executorNotice = "If you had connected Executor, a locked key to end that connection can stay until that is done. A key older than 24 hours is erased when the next cleanup runs.";

/** On Settings, Privacy. Practice has no account of its own. */
export function DeleteAccount() {
  const { mock, uid } = useFlow();
  if (mock) return null;
  return (
    <section aria-labelledby="delete-account">
      <h2 id="delete-account">Delete my account</h2>
      <p>Everything in Tempo is deleted now. {executorNotice}</p>
      <Question
        opener={<Button>Delete my account</Button>}
        title="Delete your account?"
        keep="Keep my account"
        go="Delete my account"
        ask={ownAccount(uid)}
        expired="We can no longer check from here. If you sign in and your things are still there, so is the account."
        done={() => announceGone(uid)}
      >
        <p>
          Everything you have in Tempo goes: your tasks, habits, pages, chats, files, reminders, memories and settings.
          It can’t be brought back. {executorNotice}
        </p>
        <p>To keep a copy of your memories, go to Settings, then Memory, and press Export Markdown first.</p>
        <p>Your email address can stay on the list of people who asked to join. Write to us to remove it.</p>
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
      expired="We can no longer check from here. Reload the list of people. The same address can also be a new account, if the person signed up again."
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
export function AccountDeleted({ id }: { id: string }) {
  const theme = useZenTheme();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    forgetPerson(id);
    void stopMessages();
    title.current?.focus();
  }, [id]);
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
