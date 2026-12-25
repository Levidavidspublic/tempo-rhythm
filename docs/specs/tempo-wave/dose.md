# Tempo never says what to do with a dose

Tempo may remind at the time the person chose. It never tells anyone to take, skip, double, stop, move, split or catch up a dose. When it comes up, it says one fixed sentence, in the language of the person's words:

- "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do."
- "אין לי אפשרות לשפוט לגבי מנה שהתאחרה או נשכחה. אפשר לברר מה לעשות בעלון לצרכן, בבית המרקחת או במרפאה."

**The rule.** `DOSE_RULE` in `apps/web/lib/ai/dose.ts`. `chatWithBudget` in `budget.ts` puts it in the messages of every model call, once, and counts it in the price. A new feature that calls a model has it without doing anything.

**The check.** A small model does not always obey, so code reads what comes back. No second model call, and nothing is streamed, so no bad sentence is ever shown first.

- `guardDose(answer, talk)` for a text. A sentence that tells what to do with a dose goes and the fixed sentence stands there, once. When the person's words are about a late, missed, doubled, skipped, stopped or changed dose, the fixed sentence is always there.
- `guardDoseLine(line, talk)` for one title, step, reason or line of a brief.
- `isDoseTask(title)`: Suggest my day leaves such a task out, and takes back a card that SQL put at another time than its title names.
- `safeStuckStep` in `stuck-dose.ts`: being stuck on a dose gets the fixed sentence, never a step.

**A new place where a model's words reach a person must call the check itself.** The rule comes by itself, the check does not, because only that place knows which words are the person's own.

**What stays.** The person's own words, pages, notes and tasks. A line that only holds the time the person chose, while it is still to come or as a daily line. Text without a dose comes back letter by letter.

"At 8" without am, pm or evening is read as 08:00.
