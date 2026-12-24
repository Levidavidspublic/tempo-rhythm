import { useState } from "react";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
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
  const [proposal, setProposal] = useState<Proposal>();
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
          disabled={dirty || !ask.trim() || proposal?.status === "pending"}
          onClick={() =>
            run(async () => {
              const result = await callFlow<{ proposal: Proposal }>("pages", "draft", {
                ask,
                noteId,
              });
              setProposal(result.proposal);
              setSaved(undefined);
              setAsk("");
            })
          }
        >
          {noteId ? "Draft change" : "Draft page"}
        </Button>
      </div>
      {dirty && <small>Save your changes first.</small>}
      {proposal && (
        <fieldset disabled={dirty}>
          <ProposalCard
            key={proposal.id}
            area="pages"
            proposal={proposal}
            onChange={(next, id) => {
              setProposal(next);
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
      )}
    </section>
  );
}
