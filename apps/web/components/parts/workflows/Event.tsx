import { useState } from "react";
import type { EventState, WorkflowEvent } from "../../../lib/parts/workflows/contract";
import { money } from "../../../lib/parts/workflows/rules";
import { Button } from "../../flow/ui";

const choices = {
  task: "A task was put off three times",
  page: "A page was added",
  goal: "A goal stood still for a week",
};

export default function EventControl({ state, choose, cost, busy, arm, off }: {
  state: EventState;
  choose: boolean;
  cost: number;
  busy: boolean;
  arm: (event: WorkflowEvent) => Promise<boolean>;
  off: () => Promise<boolean>;
}) {
  const [choice, select] = useState<WorkflowEvent>(state.choice ?? "task");
  const { last, title } = state;
  const reason = last?.kind === "task" && title ? "‘" + title + "’ was put off three times" :
    last && choices[last.kind].toLowerCase();
  return (
    <div>
      {state.on && state.choice && (
        <div className="wf-row">
          <p>Start by itself · {choices[state.choice]}</p>
          <Button disabled={busy} onClick={() => void off()}>Turn off</Button>
        </div>
      )}
      {last && <p>Started because <bdi>{reason}</bdi> · <time dateTime={last.at}>
        {new Date(last.at).toLocaleString("en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
      </time></p>}
      {choose && !state.on && (
        <details>
          <summary>When something happens</summary>
          <fieldset disabled={busy}>
            <legend>Start when</legend>
            <select aria-label="What happened?" value={choice} onChange={(e) => select(e.target.value as WorkflowEvent)}>
              {Object.entries(choices).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <p>Counting starts when you turn this on. Extra starts within an hour are skipped.</p>
            <p>At most {money(cost)} per run · {money(cost * 168)} per week, within your daily limit.</p>
            <Button className="primary" onClick={() => void arm(choice)}>Turn on</Button>
          </fieldset>
        </details>
      )}
    </div>
  );
}
