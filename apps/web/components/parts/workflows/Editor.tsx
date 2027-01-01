import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { type FormEvent, useId } from "react";
import { type Agent, most } from "../../../lib/parts/workflows/contract";
import { helper, highest, money, mustAsk } from "../../../lib/parts/workflows/rules";
import { type Draft, type DraftStep, edited, emptyStep, finished } from "../../../lib/parts/workflows/store";
import { Button } from "../../flow/ui";

const tooLong = (text: string, limit: number) =>
  text.length > limit ? `${text.length - limit} characters too many. Everything you wrote is still here.` : "";

function StepFields({ step, n, last, agents, change, move, remove }: {
  step: DraftStep;
  n: number;
  last: number;
  agents: Agent[];
  change: (patch: Partial<DraftStep>) => void;
  move: (by: number) => void;
  remove: () => void;
}) {
  const id = useId();
  const long = tooLong(step.words, most.words);
  const must = !!step.words.trim() && mustAsk(step.words);
  const gone = step.agent && !agents.some((agent) => agent.id === step.agent);
  const badCents = !!step.agent && !/^\d{1,6}$/.test(step.cents.trim());
  return (
    <li>
      <fieldset>
        <legend>Step {n}</legend>
        {/* No maxLength: a cut would take words away without a sound. */}
        <label>
          What should happen?
          <WritingArea
            dir="auto"
            rows={2}
            value={step.words}
            aria-invalid={!!long}
            aria-describedby={long ? id + "l" : undefined}
            onChange={(event) => change({ words: event.target.value })}
          />
        </label>
        {long && <p id={id + "l"} className="wf-note">{long}</p>}
        <label>
          Who does it?
          <select value={step.agent ?? ""} onChange={(event) => change({ agent: event.target.value || null })}>
            <option value="">{helper}</option>
            {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
            {gone && <option value={step.agent ?? ""}>Disconnected agent</option>}
          </select>
        </label>
        {step.agent ? (
          <>
            <label>
              Most it may cost, in cents
              <WritingInput
                inputMode="numeric"
                dir="ltr"
                value={step.cents}
                aria-invalid={badCents}
                aria-describedby={badCents ? id + "c" : undefined}
                onChange={(event) => change({ cents: event.target.value })}
              />
            </label>
            {badCents && <p id={id + "c"} className="wf-note">Write a whole number from 0 to {most.cents}.</p>}
          </>
        ) : (
          <p className="wf-note">It puts this step and the last result on one page. It uses no AI and costs nothing.</p>
        )}
        <label className="wf-check">
          <input
            type="checkbox"
            checked={step.ask || must}
            disabled={must}
            aria-describedby={must ? id + "y" : undefined}
            onChange={(event) => change({ ask: event.target.checked })}
          />
          Ask me before this step
        </label>
        {must && (
          <p id={id + "y"} className="wf-note">
            Tempo always asks here. The step may send, delete, pay or publish, or Tempo isn’t sure.
          </p>
        )}
        <div className="wf-row">
          {n > 1 && <Button aria-label={`Move up step ${n}`} onClick={() => move(-1)}>Move up</Button>}
          {n < last && <Button aria-label={`Move down step ${n}`} onClick={() => move(1)}>Move down</Button>}
          {last > 1 && <Button aria-label={`Remove step ${n}`} onClick={remove}>Remove</Button>}
        </div>
      </fieldset>
    </li>
  );
}

export function Editor({ draft, agents, busy, set, save, close, discard }: {
  draft: Draft;
  agents: Agent[];
  busy: boolean;
  set: (draft: Draft) => void;
  save: () => void;
  close: () => void;
  discard: () => void;
}) {
  const { name, steps } = draft;
  const put = (next: DraftStep[]) => set(edited(draft, { steps: next }));
  function move(at: number, by: number) {
    const next = [...steps];
    next.splice(at + by, 0, ...next.splice(at, 1));
    put(next);
  }
  const long = tooLong(name, most.name);
  const ready = finished(draft);
  return (
    <form
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save();
      }}
    >
      <label>
        Name
        <WritingInput
          dir="auto"
          name="name"
          autoComplete="off"
          value={name}
          aria-invalid={!!long}
          aria-describedby={long ? "wf-name-long" : undefined}
          onChange={(event) => set(edited(draft, { name: event.target.value }))}
        />
      </label>
      {long && <p id="wf-name-long" className="wf-note">{long}</p>}
      <ol className="wf-edit">
        {steps.map((step, i) => (
          <StepFields
            key={step.key}
            step={step}
            n={i + 1}
            last={steps.length}
            agents={agents}
            change={(patch) => put(steps.map((old) => (old.key === step.key ? { ...old, ...patch } : old)))}
            move={(by) => move(i, by)}
            remove={() => put(steps.filter(({ key }) => key !== step.key))}
          />
        ))}
      </ol>
      {steps.length < most.steps ? (
        <Button onClick={() => put([...steps, emptyStep()])}>Add a step</Button>
      ) : (
        <p>This workflow has its {most.steps} steps.</p>
      )}
      <p>
        What one agent writes goes on to the next one, as information.{" "}
        {ready && (highest(ready.steps) ? `All steps together cost at most ${money(highest(ready.steps))}.` : "The steps cost nothing extra.")}
      </p>
      <div className="wf-row">
        <Button type="submit" className="primary" aria-disabled={busy}>Save workflow</Button>
        <Button onClick={close}>Back, keep my words</Button>
        <Button onClick={discard}>Throw these changes away</Button>
      </div>
    </form>
  );
}
