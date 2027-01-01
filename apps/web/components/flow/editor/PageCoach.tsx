import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Help, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { emergencyAnswer } from "@/lib/ai/crisis";
import { usePlannerText } from "../Pages";
import { ProposalCard } from "../ProposalCard";
import { TooLong } from "../TooLong";
import { Button, Field, To, useFlow } from "../ui";

const MAX_ASK = 4000;

export function PageCoach({
  noteId,
  dirty,
  onText,
}: {
  noteId?: string;
  dirty?: boolean;
  onText?: (text: string) => void;
}) {
  const { run, mock, uid } = useFlow();
  // The request stays in this tab for this person. A reload brings it back and sends nothing.
  const draft = usePlannerText("page-coach:" + uid + ":" + (noteId ?? "new"));
  const ask = draft.title.value;
  // The rich editor stays editable inside a disabled fieldset. Let the
  // page reconcile the saved version with any newer draft on refresh.
  const edited = useRef(dirty);
  useLayoutEffect(() => { edited.current = dirty; }, [dirty]);
  const [cards, setCards] = useState<Proposal[]>([]);
  const [modelFailed, setModelFailed] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    if (mock) return;
    let active = true;
    callFlow<{ proposals: Proposal[] }>("pages", "proposals.list", {
      status: "pending",
      from: { area: "coach", id: noteId ?? null },
    }).then(({ proposals }) => {
      if (!active) return;
      const matching = proposals.filter(
        (item) => item.kind === "page" && item.payload.noteId === noteId
      );
      setCards((current) => [
        ...current,
        ...matching.filter((item) => !current.some((card) => card.id === item.id)),
      ]);
    }).catch(() => {
      if (active) setLoadFailed(true);
    });
    return () => { active = false; };
  }, [mock, noteId]);
  const [saved, setSaved] = useState<string>();
  const gate = useHelpGate();
  const field = useRef<HTMLInputElement>(null);
  const [closed, close] = useState(false);
  const [pressed, press] = useState(false);
  const worried = gate.read(ask);
  const write = (text: string) => {
    gate.reset();
    close(false);
    press(false);
    draft.write(text, "");
  };
  // Tempo answered with help itself: the numbers get their own row, as while writing.
  const [read, markRead] = useState("");
  const urgent = cards.find((card) => card.id !== read && emergencyAnswer(card.why));
  if (mock) return null;
  return (
    <section className="page-coach">
      <div className="line">
        <Field
          ref={field}
          label="Ask the coach"
          value={ask}
          aria-describedby={ask.length > MAX_ASK ? "page-ask-long" : undefined}
          placeholder="What should I write or change?"
          onChange={(e) => write(e.target.value)}
        />
        <Button
          disabled={dirty || !ask.trim() || cards.some((card) => card.status === "pending")}
          onClick={() => {
            if (worried) {
              close(false);
              press(true);
              return;
            }
            if (ask.length > MAX_ASK) return;
            void run(async () => {
              setModelFailed(false);
              const result = await callFlow<{ proposal: Proposal }>("pages", "draft", { ask, noteId })
                .then(answer => {
                  if (!answer.proposal?.status || !answer.proposal.payload) throw Error("Missing draft");
                  return answer;
                }).catch(error => {
                  setModelFailed(true);
                  throw error;
                });
              setCards([result.proposal]);
              setSaved(undefined);
              // Refused: the request stays, and the card says why.
              if (result.proposal.status === "rejected") return result;
              write("");
            });
          }}
        >
          {noteId ? "Draft change" : "Draft page"}
        </Button>
      </div>
      {worried && (
        <Help
          folded={closed}
          hint={worried.hint}
          typing={!pressed}
          close={() => {
            gate.close(worried);
            close(true);
            field.current?.focus();
          }}
        />
      )}
      {!worried && urgent && <Help close={() => { markRead(urgent.id); field.current?.focus(); }} />}
      <TooLong text={ask} limit={MAX_ASK} id="page-ask-long" />
      {draft.notice}
      {modelFailed && <HelpDoor failure />}
      {dirty && <small>Save your changes first.</small>}
      {loadFailed && <small>Could not load waiting drafts. Reload to try again.</small>}
      {cards.map((proposal) => (
        <fieldset key={proposal.id} disabled={dirty}>
          {proposal !== urgent && <ReplyHelp text={proposal.why} />}
          <ProposalCard
            key={proposal.id}
            area="pages"
            proposal={proposal}
            onChange={(next, id) => {
              setCards((current) => current.map((card) => card.id === next.id ? next : card));
              setSaved(id);
              if (edited.current) return;
              if (next.status === "accepted") onText?.(String(next.payload.after));
              if (next.status === "undone") onText?.(String(next.payload.before));
            }}
          />
          {!noteId && saved && proposal.status === "accepted" && (
            <To screen="page" id={saved}>
              Open page
            </To>
          )}
        </fieldset>
      ))}
    </section>
  );
}
