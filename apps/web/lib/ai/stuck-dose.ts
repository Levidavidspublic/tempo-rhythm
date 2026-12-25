// "I'm stuck" and a dose. Being stuck on a dose never gives a step: every step towards taking it would say to take it.
// Apart from coach-stuck.ts, because the Coach screen loads that file in the browser and needs none of this.
import { ASK_NEXT, stepReply, type StuckStep, stuckStep, subject } from "./coach-stuck";
import { asksAboutDose, DOSE_EN, DOSE_HE, doseSentence, isDoseTask } from "./dose";

type Args = Parameters<typeof stuckStep>;
const isDose = (text: string) => isDoseTask(text) || asksAboutDose(text);

/**
 * stuckStep, but a dose only gets the fixed sentence. When the person is stuck on something else and also names a late
 * dose, the sentence stands behind the step.
 */
export async function safeStuckStep(state: Args[0], ask: Args[1]): Promise<StuckStep> {
  const { task, text } = state;
  const fixed = doseSentence(text || task?.title || "");
  const late = asksAboutDose(text);
  const rest = text.split(/[,.;!?\n]+|\band\b/).filter((part) => subject(part) && !isDose(part));
  if (task ? isDoseTask(task.title) : isDose(text) && !rest.length) return { firstStep: fixed, minutes: 1, askNext: ASK_NEXT };
  const step = await stuckStep(
    {
      ...state,
      text: late ? rest.join(". ") : text,
      task: task && {
        ...task,
        checklist: Array.isArray(task.checklist) ? task.checklist.filter((s) => !isDoseTask(String(s?.text ?? ""))) : task.checklist,
      },
    },
    ask
  );
  return late ? { ...step, firstStep: `${step.firstStep} ${fixed}` } : step;
}

/** The step as a chat answer. The fixed sentence stands alone: there is no next step to ask for. */
export const safeStepReply = (step: StuckStep) =>
  step.firstStep === DOSE_EN || step.firstStep === DOSE_HE ? step.firstStep : stepReply(step);
