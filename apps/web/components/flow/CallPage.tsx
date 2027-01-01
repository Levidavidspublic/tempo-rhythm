import { useState } from "react";
import { ReadAloudButton } from "@/components/chat/ReadAloudButton";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import type { Row } from "@/lib/insforge/flow/contract";
import { usePlannerText } from "./Pages";
import { Area, Button, useFlow } from "./ui";

export function CallPage({ task }: { task: Row<"tasks"> }) {
  const { create, run } = useFlow();
  const [shown, show] = useState(false);
  const draft = usePlannerText("call:" + task._id);
  const gate = useHelpGate();
  const question = task.checklist?.find(step => !step.completed)?.text;
  const brief = [task.title, task.description?.slice(0, 400),
    question ? "What do we need for this step? " + question : "What should we do next?"].filter(Boolean).join("\n");
  const body = brief + "\nAnswer: " + draft.description.value;
  const warning = gate.read(body);
  return <>
    <Button className="link" onClick={() => show(!shown)} aria-expanded={shown}>Prepare a call</Button>
    {shown && <section className="stack text-lg">
      <p className="whitespace-pre-line" dir="auto">{brief}</p>
      <Area label="Answer" {...draft.description} />
      {warning ? <Help typing line={warning.line} hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} /> : <>
        <ReadAloudButton id={"call-" + task._id} text={draft.description.value ? body : brief} />
        <Button onClick={() => run(() => create("notes", { title: "Call · " + task.title.slice(0, 100), body,
          pageType: "plain" }), () => {
          draft.clear();
          show(false);
        })}>Save call notes</Button>
      </>}
    </section>}
  </>;
}
