import { copy } from "./copy";
import { truth } from "./honest";
import { tours } from "./tours";

/**
 * Every fixed English sentence he can say, taken from the lists themselves. scripts/voice/record.ts records exactly
 * these. The fixed lines for danger and medicine are not among them: no figure and no recording speaks those.
 */
export const spoken = (): string[] => {
  const { hello, done, lost, failed, notice, limit } = copy.en;
  return [...new Set([hello, truth.en, done, lost, failed, notice, limit, ...tours.flatMap((tour) => tour.steps.map((step) => step.say.en))])];
};
