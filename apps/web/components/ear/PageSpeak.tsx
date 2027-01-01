"use client";

// A page keeps itself while somebody writes. So spoken words wait in a field of their own, where they can be read and
// corrected, until the person puts them into the page.
import { useState } from "react";
import { usePlannerText } from "@/components/flow/Pages";
import { Area, Button } from "@/components/flow/ui";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { Spoken } from "./Ear";

export function PageSpeak({ page, add }: { page: string; add: (words: string) => void }) {
  const draft = usePlannerText("speak:" + page);
  const words = draft.description.value;
  const [open, show] = useState(!!words);
  const gate = useHelpGate();
  const warning = gate.read(words);
  if (!open) return <Button onClick={() => show(true)}>Speak into this page</Button>;
  return (
    <section className="ear-page" aria-label="Speak into this page">
      <Spoken>
        <Area label="Spoken words" rows={3} {...draft.description} onChange={(event) => {
          gate.reset();
          draft.description.onChange(event);
        }} />
      </Spoken>
      {warning && <Help typing line={warning.line} hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} />}
      <div className="line">
        <Button className="primary" disabled={!words.trim()} disabledReason="Speak or type first." onClick={() => {
          add(words.trim());
          draft.clear();
          show(false);
        }}>Put into the page</Button>
        <Button onClick={() => show(false)}>Close</Button>
      </div>
    </section>
  );
}
