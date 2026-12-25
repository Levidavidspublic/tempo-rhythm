# Tempo never says what to do with a medicine

Code: `apps/web/lib/ai/dose.ts`. It may be too careful. It may not be clever: a new exemption is a new hole.

**The rule for the model.** `DOSE_RULE` goes into every call through `chatWithBudget`, once, and into its price.

**A. The person's words decide, before a model is asked.** `doseTalk(said, earlier)` reads only what the person wrote.

- `emergency` (too many, too much, a whole box, an overdose, a double dose while feeling ill): the emergency numbers of the help panel, and nothing else.
- `dose` (a medicine word with late, missed, forgot, skip, twice, two, stop, change, now, "should I take", or a short "should I take it?" after such a talk): the fixed sentence once, then "I can help with the rest of your day. What else is on it?"
- An errand or a reminder is neither.

Chat, Coach and "I'm stuck" then ask no model. In rooms and for a webhook the same answer takes the place of the whole reply. A job page starts with the fixed sentence. In a brain dump such a line becomes a note, never a task.

**B. In every other answer, what speaks of a medicine goes.** `withoutMedicine` for a text, `saysMedicine` for one title, step, reason or memory. The whole sentence, list line, table or card goes. In a talk about a medicine "take it", "skip that one", "wait two hours" go too. Three things stay:

- an errand (buy, collect, refill, pharmacy) without take, skip, double or stop;
- the person's own words: every line that the page had before, and a quote of this message in a memory or a card;
- on a page only: a sentence about other people, that is no order and does not speak to "you".

Nothing left: one line, "I leave your medicine to you and your doctor."

**C. Suggest my day** never gives a time to a task that names a medicine, unless it is an errand. The list of cards leaves such a card out, and accepting it is refused.

**A new place where a model's words reach a person must call B itself**, and A when a person asks something there.

**Answers that run out of room.** `apps/web/lib/ai/cut.ts`. A cut answer ends at its last whole sentence or line, a card without an end is not shown, and an answer without words says so and is not remembered. A cut rewrite of a page is a failed answer: half a page must not replace a whole one.
