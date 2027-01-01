import { useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import type { Row } from "@/lib/insforge/flow/contract";
import { usePlannerText } from "./Pages";
import { Area, Button, useFlow } from "./ui";

export function MailDraft({ task }: { task: Row<"tasks"> }) {
  const { create, run } = useFlow();
  const [shown, show] = useState(false);
  const [notice, report] = useState("");
  const draft = usePlannerText("email:" + task._id, "",
    ["Hello,", "I’m writing about " + task.title + ".", task.description, "What works for you?", "Thanks"].filter(Boolean).join("\n\n"));
  const body = draft.description.value;
  const gate = useHelpGate();
  const warning = gate.read(body);
  return <>
    <Button className="link" aria-expanded={shown} onClick={() => show(!shown)}>Draft an email</Button>
    {shown && <section className="stack text-lg">
      <p>No sending account is connected here. You send from your mail app.</p>
      {draft.review || <>
        <Area label="Email draft" {...draft.description} onChange={event => {
          gate.reset();
          report("");
          draft.description.onChange(event);
        }} />
        {warning ? <Help typing line={warning.line} hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} /> :
          <div className="line">
            <Button disabled={!body.trim()} onClick={() => run(() => create("notes", {
              title: "Email · " + task.title.slice(0, 100), body, pageType: "plain",
            }), () => report("Draft saved in Notes."))}>Save draft</Button>
            <Button onClick={async () => {
              try {
                await navigator.clipboard.writeText(body);
                report("Copied.");
              } catch {
                report("Select the draft and copy it manually.");
              }
            }}>Copy draft</Button>
            <a className="underline" href={"mailto:?subject=" + encodeURIComponent(task.title) + "&body=" + encodeURIComponent(body)}>Open mail app</a>
          </div>}
        <output>{notice}</output>
      </>}
    </section>}
  </>;
}
