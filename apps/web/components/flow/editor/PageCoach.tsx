import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { useEffect, useState } from "react";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { ReplyHelp } from "@/components/coach-crisis/Help";
import { ProposalCard } from "../ProposalCard";
import { Button, Field, To, useFlow } from "../ui";

export function PageCoach({
  noteId,
  dirty,
  onText,
}: {
  noteId?: string;
  dirty?: boolean;
  onText?: (text: string) => void;
}) {
  const { run, mock } = useFlow();
  const [ask, setAsk] = useState("");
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
  if (mock) return null;
  return (
    <section className="page-coach">
      <div className="line">
        <Field
          label="Ask the coach"
          value={ask}
          maxLength={4000}
          placeholder="What should I write or change?"
          onChange={(e) => setAsk(e.target.value)}
        />
        <Button
          disabled={dirty || !ask.trim() || cards.some((card) => card.status === "pending")}
          onClick={() =>
            run(async () => {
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
              setAsk("");
            })
          }
        >
          {noteId ? "Draft change" : "Draft page"}
        </Button>
      </div>
      {modelFailed && <HelpDoor failure />}
      {dirty && <small>Save your changes first.</small>}
      {loadFailed && <small>Could not load waiting drafts. Reload to try again.</small>}
      {cards.map((proposal) => (
        <fieldset key={proposal.id} disabled={dirty}>
          <ReplyHelp text={proposal.why} />
          <ProposalCard
            key={proposal.id}
            area="pages"
            proposal={proposal}
            onChange={(next, id) => {
              setCards((current) => current.map((card) => card.id === next.id ? next : card));
              setSaved(id);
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
