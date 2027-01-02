import { useState } from "react";
import { Help, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { ReadAloudButton } from "@/components/chat/ReadAloudButton";
import { Spoken } from "@/components/ear/Ear";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { usePlannerText } from "./Pages";
import { Area, Button, type Held, Sheet, useFlow } from "./ui";

type Review = { proposals: Proposal[]; later: string[]; help?: string };

export function DumpReview({ hold }: { hold?: Held }) {
  const { cal, create, go, run } = useFlow();
  const draft = usePlannerText("dump-review");
  const text = draft.description.value;
  const own = useState(false);
  const [shown, show] = hold ? [hold.shown, hold.show] : own;
  const [review, set] = useState<Review>();
  const [saved, remember] = useState("");
  const gate = useHelpGate();
  const warning = gate.read(text);
  const lines = text.split(/\r?\n|;\s*/).filter(line => line.trim());
  const question = "What would you like to change?";
  return <>
    {!hold && <Button className="link" onClick={() => show(true)}>Empty my head</Button>}
    {shown && <Sheet label="Brain dump" close={() => show(false)}>
      <div className="stack text-lg">
        <Spoken><Area label="Type or dictate your thoughts" {...draft.description} onChange={event => {
          gate.reset();
          set(undefined);
          draft.description.onChange(event);
        }} /></Spoken>
        {warning ? <Help typing line={warning.line} hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} /> :
          !review ? <>
            <p>Your original goes into Notes. Nothing starts.</p>
            <Button className="primary" disabled={!text.trim() || text.length > 20000} onClick={() => run(async () => {
              if (text !== saved) {
                await create("notes", { title: "Brain dump", body: text, pageType: "brain-dump" });
                remember(text);
              }
              const result = await callFlow<Review>("capture", "split", { text, timeZone: cal.timeZone });
              set(result);
            })}>Save and read back</Button>
          </> : review.help ? <ReplyHelp text={review.help} /> : <>
            <p>Saved. Check the highlighted words.</p>
            <ol className="list-decimal ps-6">{lines.map((line, index) => {
              const uncertain = review.later.some(part => line.toLowerCase().includes(part.trim().toLowerCase())) ||
                !review.proposals.some(p => p.confidence >= 0.7 && line.toLowerCase().includes(p.title.toLowerCase()));
              return <li key={index} dir="auto">{uncertain ? <mark>{line}</mark> : line}</li>;
            })}</ol>
            <ReadAloudButton id="dump-review" text={lines.join(". ") + ". " + question} />
            <p>{question}</p>
            <Button onClick={() => go("dump")}>Review suggestions</Button>
          </>}
      </div>
    </Sheet>}
  </>;
}
