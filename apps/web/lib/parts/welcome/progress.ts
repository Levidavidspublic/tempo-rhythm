export const stages = ["voice", "size", "motion", "sound", "task", "step", "try", "done"] as const;
export type Stage = typeof stages[number];
export type Progress = {
  stage: Stage;
  direct?: boolean;
  sound?: boolean;
  task?: string;
  step?: string;
  paused?: boolean;
};

export function key(owner: string) {
  return `tempo:welcome:1:${owner}`;
}

function id(value: unknown) {
  return typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
    ? value : undefined;
}

// Only opaque pointers and fixed choices. Drafts belong to the planner.
export function decode(raw: string | null, damaged?: () => void): Progress {
  try {
    const p = JSON.parse(raw ?? "null");
    if (p && stages.includes(p.stage)) {
      const task = id(p.task);
      const step = task && id(p.step);
      let stage = p.stage;
      if (stage === "try" && !step) stage = "step";
      if (stage === "step" && !task) stage = "task";
      return {
        stage, task, step, paused: p.paused === true,
        direct: typeof p.direct === "boolean" ? p.direct : undefined,
        sound: typeof p.sound === "boolean" ? p.sound : undefined,
      };
    }
  } catch { /* Start again if browser data was damaged. */ }
  if (raw !== null) damaged?.();
  return { stage: "voice" };
}

export function skip(stage: Stage): Stage {
  const index = stages.indexOf(stage);
  return index < stages.indexOf("task") ? stages[index + 1] : "done";
}

export interface StepHint {
  prompt(direct: boolean): string;
}

export const exampleHint: StepHint = {
  prompt: direct => direct ? "Name a step you can do in two minutes." :
    "What feels small enough to try? For a letter, you could open a blank page.",
};
