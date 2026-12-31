// The caller supplies only the body returned by the consent-checked read.
// No account ID, mood, review, sources or journal history cross this boundary.
export interface JournalCoach {
  reflect(body: string): string;
}

export const exampleCoach: JournalCoach = {
  reflect(body) {
    const quote = Array.from(body).slice(0, 120).join("");
    return "You wrote “" + quote + (quote.length < body.length ? "…" : "") + "”. What would you like to carry forward?";
  },
};
