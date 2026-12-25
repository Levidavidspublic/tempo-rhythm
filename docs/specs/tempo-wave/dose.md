# Tempo never says what to do with a medicine

Code: `apps/web/lib/ai/dose.ts`. It may be too careful. It may not be clever: a new exemption is a new hole.

**The rule.** A model never sees a medicine, and every answer to a message with one carries the way to help. So a wrong guess is harmless.

**The words.** `namesMedicine` is the one vocabulary, read sentence by sentence; a line break inside a sentence is a space. Four words have a second meaning, decided in the same sentence and nothing wider: a tablet is a medicine beside a sign of intake (`INTAKE`, `COUNTED`); tablets are one unless a word of `EQUIPMENT` stands beside them, syrup when somebody drinks it or beside a cough or a cold (`DRUNK`), the Hebrew word for a pill unless a sport stands beside it, the one for a dose unless it is food.

**A. Who answers.** `route(said, earlier)` reads only what the person wrote and gives `own` or `ask`, no third thing. A message that names a medicine never goes to a model, not even in part. Code answers, in this order:

1. Help: somebody took a medicine and there is a sign of much. A "not" only counts at the act itself ("I did not take too many").
2. The fixed sentence: late, missed, moved, another amount, a question about taking. Also a short next message after such a talk. This and help are `doseTalk`.
3. Keep: only to remind, add, put, note, schedule, buy or fetch.
4. Remember: how to remember to take it.
5. Plan: a plan, a routine, a list, or what to do first. Tempo asks for the same without the medicine.
6. Any: everything else. Also a message about taking or about "it" when one of the last two messages named a medicine, and a question of up to six words right behind one.

Every text except help ends with the same sentence on too much and 101 (`dose-lines.ts`), so a wrong guess between them does no harm.

In "I'm stuck" the chosen task and the words are read together (`stuckRoute`). A task about a medicine gets no step. An ordinary task with a medicine in its text or checklist stays whole, and the wall takes those lines out.

**B. The wall.** `chatWithBudget` cuts every prompt with `withoutMedicineIn`: an earlier message with a medicine is left out; in Tempo's own text, a brief and the last message only the lines go. Such a line with a time keeps its list mark and its time, as "busy", and nothing of the name. In JSON only the text that names one goes. Chat also leaves out a memory, a task, a page or a file about one as a whole; a guide of Tempo's own only loses the sentence. Three places say `keepsMedicine`, because they sort or write the person's own words: the split of a brain dump, a page draft and a job. A new place is behind the wall without doing anything.

**C. What a model writes.** It never saw a medicine, so an answer that names one goes whole, card included, and any comes. An answer that names none stays letter by letter (`withoutMedicine`, `saysMedicine`). In a job about one "take it" and "400 mg" count too.

On a page every line of theirs about a medicine stands as it was, apart from list marks and spaces. One that the model lost or changed goes back to its place; when nobody knows its place, there is no draft. A new line about a medicine goes, and the reason of the draft says so.

`DOSE_RULE` still goes into every call through `chatWithBudget`, once, and into its price.

In rooms and for a webhook Tempo's own answer takes the place of the whole reply. An outside agent still gets what the person wrote. A job page starts with the fixed sentence. In a brain dump a line about a dose is always a note, found by code.

The person's own words stay. In a brain dump the place of the quote decides: when it touches a sentence that names a medicine, the card is that whole sentence as typed, and covers only it; what does not fit into a title is left over. A note grows to all whole sentences that its quote touches; its title is the first one that names a medicine. A row for a sentence that is on a card already adds nothing. A kept memory about a medicine is all sentences of the message that name one, in one row. "Remember that ..." gets its card also when code answers.

Every check reads a text through one function, `plain`: one form for each letter, a trademark sign as a space, the escapes of JSON as JSON reads them, and a Markdown mark both as nothing and as a space, each for itself.

**D. Suggest my day** never gives a time to a task that names a medicine, unless the task is to fetch one. The model that chooses gets no task with one at all. The list of cards leaves such a card out. `refusedMedicine` in `proposals.ts` stands before every way to accept a card; the card then says "Tempo does not plan medicine. Nothing was saved."

**Times in a brain dump.** One question: does the person's sentence hold a digit, noon, midnight, or an hour in words? Then day and time stay as the model gave them, and the person sees the card, with their own sentence as its title, before anything is saved. If not, there is no time.

**A late answer of a webhook agent.** One agent can have several open turns, each for its own message. The callback names its turn, and the end of a turn id is a short hash of its start and its message (`newTurn` in `rooms.ts`), so the check reads the talk up to that message. A callback that names a turn must find it. Without a turn `messageId` says it, and without that every message that was put to this agent since its last answer counts, also from another agent. When nothing was asked of it, when the turn or message it names is not there, or when the talk cannot be read, nothing is posted and the agent gets 503, so it can try again.

**A new place where a model's words reach a person must call C itself**, and A when a person asks something there.

**Answers that run out of room.** `apps/web/lib/ai/cut.ts`. A cut answer ends at its last whole sentence or line, a card without an end is not shown, and an answer without words says so and is not remembered. A cut JSON is a failed answer everywhere, but it was paid for. A cut or empty rewrite of a page is a failed answer too: it must not replace the person's page.
