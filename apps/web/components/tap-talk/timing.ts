/** Monotonic milliseconds on one clock per turn. First word requires audible
 * onset measurement, never a queue, network, or scheduled-playback timestamp. */
export type Timing = {
  speechEnd: number;
  modelStart: number;
  firstSentence: number;
  firstWord: number;
};

function summarize(turns: Timing[]) {
  function stats(metric: (turn: Timing) => number) {
    const values = turns.map(metric).sort((a, b) => a - b);
    const rank = (p: number) => values[Math.ceil(values.length * p) - 1];
    return { p50: rank(.5), p90: rank(.9) };
  }
  return {
    modelMs: stats(t => t.firstSentence - t.modelStart),
    sentenceMs: stats(t => t.firstSentence - t.speechEnd),
    wordMs: stats(t => t.firstWord - t.speechEnd),
  };
}

export async function benchmark(measure: (person: 0 | 1, trial: number) => Promise<Timing>) {
  async function sample(person: 0 | 1, trial: number) {
    const turn = await measure(person, trial);
    const stamps = [turn.speechEnd, turn.modelStart, turn.firstSentence, turn.firstWord];
    if (!stamps.every((n, i) => Number.isFinite(n) && (!i || n >= stamps[i - 1]))) {
      throw new Error("Missing or inconsistent speech timing.");
    }
    return turn;
  }
  const alone: Timing[] = [];
  const together: Timing[][] = [[], []];
  for (let i = 0; i < 20; i++) alone.push(await sample(0, i));
  for (let i = 0; i < 20; i++) {
    const pair = await Promise.all([sample(0, i), sample(1, i)]);
    pair.forEach((value, index) => { together[index].push(value); });
  }
  return { alone: summarize(alone), together: together.map(summarize) };
}
