# Tempo never says what to do with a medicine

Code: `apps/web/lib/ai/dose.ts`. It may be too careful. It may not be clever: a new exemption is a new hole.

**The rule for the model.** `DOSE_RULE` goes into every call through `chatWithBudget`, once, and into its price.

**A. The person's words decide, before a model is asked.** `doseTalk(said, earlier)` reads only what the person wrote.

- `emergency` (too many, too much, a whole box, an overdose, a double dose while feeling ill): the emergency numbers of the help panel, and nothing else. "I took too much" and "I swallowed the whole box" need no word for a medicine.
- `dose` (a medicine word with late, missed, forgot, skip, twice, two, stop, change, now, "should I take"): the fixed sentence once, then "I can help with the rest of your day. What else is on it?" In a message of up to 12 words the two need not stand in one sentence. After such a talk, a next message of up to 3 words with now, it, that, take or skip counts too.
- An errand or a reminder is neither, when the message begins with it, is no question, and says nothing of a dose that is not as planned.
- The Hebrew word for a dose is also a dish. It counts beside a word about taking.

Chat, Coach and "I'm stuck" then ask no model. In "I'm stuck" the answer has `alone: true`, and the screen shows no step title, no minutes and no next step. In rooms and for a webhook the same answer takes the place of the whole reply. A job page starts with the fixed sentence. In a brain dump such a line is always a note, found by code and not by the model.

**B. What a model wrote and names a medicine goes.** `withoutMedicine` for a text, `saysMedicine` for one title, step, reason or memory. The whole sentence, list line, table or card goes. In a talk about a medicine "take it", "skip that one", "wait two hours" go too. There is no exemption for errands or for other people.

Only the person's own words stay: every line that the page had before, letter by letter, set aside before anything is read; and a quote of this message (whole words and whole numbers) in a memory or a card. A page draft that lost lines says so in its reason, never on the page.

Nothing left: one line, "I leave your medicine to you and your doctor."

**C. Suggest my day** never gives a time to a task that names a medicine, unless the task is to fetch one. The list of cards leaves such a card out. `refusedMedicine` in `proposals.ts` stands before every way to accept a card; the card then says "Tempo does not plan medicine. Nothing was saved."

**Times in a brain dump.** A time for a medicine stays when the person wrote it, in any form (`server/ops/flow/times.ts`). Another time is taken away.

**A late answer of a webhook agent.** One agent can have several open turns, each for its own message. The callback names its turn, and the end of a turn id is a short hash of its start and its message (`newTurn` in `rooms.ts`), so the check reads the talk up to that message. Without a turn it can read, `messageId` says it, and without that every message since the agent's last answer counts. When the talk cannot be read, nothing is posted and the agent gets 503, so it can try again.

**A new place where a model's words reach a person must call B itself**, and A when a person asks something there.

**Answers that run out of room.** `apps/web/lib/ai/cut.ts`. A cut answer ends at its last whole sentence or line, a card without an end is not shown, and an answer without words says so and is not remembered. A cut JSON is a failed answer everywhere, but it was paid for. A cut or empty rewrite of a page is a failed answer too: it must not replace the person's page.
