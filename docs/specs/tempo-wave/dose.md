# Tempo never says what to do with a medicine

Code: `apps/web/lib/ai/dose.ts`. It may be too careful. It may not be clever: a new exemption is a new hole.

**The rule.** A model never sees a medicine, and every answer to a message with one carries the way to help. So a wrong guess is harmless.

**The words.** `namesMedicine` is the one vocabulary, read sentence by sentence. In doubt it is a medicine, except beside a word of the other thing (`OTHERS`): a computer tablet, a ball, syrup on a pancake.

**A. Who answers.** `route(said, earlier)` reads only what the person wrote. In "I'm stuck" the chosen task and the words are read together (`stuckRoute`). Code answers, in this order:

1. Help: somebody took a medicine and there is a sign of much. A "not" only counts at the act itself ("I did not take too many").
2. The fixed sentence: late, missed, moved, another amount, a question about taking. Also a short next message after such a talk. This and help are `doseTalk`.
3. Keep: only to remind, add, put, note, schedule, buy or fetch.
4. Remember: how to remember to take it.
5. Any: everything else.

**The one way to a model.** The message asks for a plan, a routine, a list, or what to do first. `cut` takes the medicine out: a sentence that names one goes whole, or one item of a row. The rest is sent only when it still holds the request, nothing in it points back (it, that, another) and no other question stands beside it. Else: any. The answer starts with the `out` line.

**B. The wall.** `chatWithBudget` cuts every prompt with `withoutMedicineIn`: an earlier message with a medicine is left out or cut like a new one; in Tempo's own text, a brief and the last message only the lines go. A line of a day plan keeps its time, as "busy". Chat also leaves out a memory, a task, a page or a source about one as a whole. Three places say `keepsMedicine`, because they sort or write the person's own words: a brain dump, a page and a job. A new place is behind the wall without doing anything.

**C. What a model writes.** Every sentence, heading, step, card entry or title that names a medicine goes, with no exception (`withoutMedicine`, `saysMedicine`). In a talk about one "take it" and "400 mg" go too. An entry of a list or a checklist goes and the rest closes up; a title takes the card along. What leans on something that went goes too. Nothing left: any. `sentences.ts` takes the lines out and knows nothing of medicines.

`DOSE_RULE` still goes into every call through `chatWithBudget`, once, and into its price.

In rooms and for a webhook Tempo's own answer takes the place of the whole reply. An outside agent still gets what the person wrote. A job page starts with the fixed sentence. In a brain dump a line about a dose is always a note, found by code.

The person's own words stay. On a page: every line that the page had before, letter by letter. In a brain dump the place of the quote decides: when it touches a sentence that names a medicine, the card is that whole sentence as typed, and covers only it. A note grows to all whole sentences that its quote touches; its title is the first one that names a medicine. A row for a sentence that is on a card already adds nothing. A kept memory about a medicine is all sentences of the message that name one, in one row. "Remember that ..." gets its card also when code answers. A page draft that lost lines says so in its reason, never on the page.

Every check reads a text through one function, `plain`: one form for each letter, a trademark sign as a space, the escapes of JSON as JSON reads them, and a Markdown mark both as nothing and as a space, each for itself.

**D. Suggest my day** never gives a time to a task that names a medicine, unless the task is to fetch one. The model that chooses gets no task with one at all. The list of cards leaves such a card out. `refusedMedicine` in `proposals.ts` stands before every way to accept a card; the card then says "Tempo does not plan medicine. Nothing was saved."

**Times in a brain dump.** One question: does the person's sentence hold a digit, noon, midnight, or an hour in words? Then day and time stay as the model gave them, and the person sees the card, with their own sentence as its title, before anything is saved. If not, there is no time.

**A late answer of a webhook agent.** One agent can have several open turns, each for its own message. The callback names its turn, and the end of a turn id is a short hash of its start and its message (`newTurn` in `rooms.ts`), so the check reads the talk up to that message. A callback that names a turn must find it. Without a turn `messageId` says it, and without that every message that was put to this agent since its last answer counts, also from another agent. When nothing was asked of it, when the turn or message it names is not there, or when the talk cannot be read, nothing is posted and the agent gets 503, so it can try again.

**A new place where a model's words reach a person must call C itself**, and A when a person asks something there.

**Answers that run out of room.** `apps/web/lib/ai/cut.ts`. A cut answer ends at its last whole sentence or line, a card without an end is not shown, and an answer without words says so and is not remembered. A cut JSON is a failed answer everywhere, but it was paid for. A cut or empty rewrite of a page is a failed answer too: it must not replace the person's page.
