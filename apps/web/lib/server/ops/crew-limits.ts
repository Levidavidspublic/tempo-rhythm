export const DEPTH =
  "This job cannot start another job. The chain is already at its limit. Stop a job in the chain, then try again.";
export const GAP =
  "A repeat waits 24 hours after the last one. Nothing new was started. Wait until the 24 hours have passed, or correct the daily job that is already waiting.";

/** One sentence after Stop all: what stopped, Resume, and what must be set up again. */
export function stoppedWords(jobs: number) {
  const n = jobs === 1 ? "1 job" : `${jobs} jobs`;
  return `Stopped ${n}. Each job has Resume. Outside jobs, repeats and the morning wake must be set up again.`;
}
