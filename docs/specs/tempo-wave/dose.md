# Tempo never says what to do with a medicine

Code: `apps/web/lib/ai/dose.ts`. It may be too careful. It may not be clever: a new exemption is a new hole.

**The rule.** A model never sees a medicine, and every answer to a message with one carries the way to help. So a wrong guess is harmless.

**The words.** `namesMedicine` is the one vocabulary, read sentence by sentence; a line break inside a sentence is a space. Four words have a second meaning, decided in the same sentence and nothing wider: a tablet is a medicine beside a sign of intake (`INTAKE`, `COUNTED`); tablets are one unless a word of `EQUIPMENT` stands beside them, syrup when somebody drinks it or beside a cough or a cold (`DRUNK`), the Hebrew word for a pill unless a sport stands beside it, the one for a dose unless it is food. The forms come from a rule, not a list: an English name takes a plural and any mark, a line break or nothing between its parts; a Hebrew one its plural and "my" to "their" behind both, with one yod or two (`dose-words.ts`). The Hebrew verbs of taking, swallowing and drinking are one list by root, `TAKE_HE`, for a syrup and a mineral; the words with two meanings keep the short list `TAKE`. A ball is a ball with its sport, a game, a training or a court directly behind it with ל, whatever the verb. With one elsewhere in the sentence it is a pill beside any verb of taking or a sign of illness. "מנת X" and "מנה של X" are a medicine when X is a mineral, a vitamin or a time of day, and when the dose of somebody on a fixed list (`PEOPLE`) was forgotten or missed; for a number see decision A; else food. Every such word begins and ends at a word border, so הזמנת and שמנת are none. שתי is a number. A syrup with a food directly behind it is food. A figure that is glued to a name ("Advil200mg") stands alone. מנת is a dose beside a time of day or a word of taking, but not in על מנת. A refill is a medicine unless a word of drink stands beside it.

**Two decisions of the lead.** They end the swinging between "food" and "dose". The lists stand in `dose-words.ts`.

- **A. A portion with a number.** "מנה של", "המנה של" or "מנת" with an hour or a number, together with a word of taking, missing, forgetting, reminding or asking (אפשר, מותר, צריך, צריכה, צריכים, האם, מתי, כדאי), is a dose. The only way out is a food of one fixed list (`FOODS`) directly behind the number. A food that is not on the list gets the text about medicine. That is accepted: the safe side wins.
- **B. Vitamins and food supplements are medicines, everywhere,** when they are a thing one takes: vitamin D, B12, iron, omega 3, magnesium, zinc, melatonin; ויטמין, ברזל, אומגה, מגנזיום, אבץ, תוסף, תוספי תזונה. Vitamins, magnesium and their like always are. Iron, zinc, omega, B12 and תוסף have a second meaning (`METALS`): "iron the shirt", "שער הברזל" and "a zinc roof" stay ordinary.

**A. Who answers.** `route(said, earlier)` reads only what the person wrote and gives `own` or `ask`, no third thing. A message that names a medicine never goes to a model, not even in part. Code answers, in this order:

1. Help: somebody took a medicine and there is a sign of much. A "not" only counts at the act itself ("I did not take too many").
2. The fixed sentence: late, missed, moved, another amount, a question about taking. Also a short next message after such a talk. This and help are `doseTalk`.
3. Keep: only to remind, add, put, note, schedule, buy or fetch.
4. Remember: how to remember to take it.
5. Plan: a plan, a routine, a list, or what to do first, also when "two calls" or "buy milk" stands among the other things. This comes before Keep. The wish itself ("Make a list to", "תכין רשימה של") is cut off first, and then the things are looked at. Tempo asks for the same without the medicine.
6. Any: everything else. Also a message about taking or about "it" when one of the last two messages named a medicine, and a question of up to six words right behind one.

Every text (`LINES` in `dose-lines.ts`) carries 101, so a wrong guess between them does no harm.

In "I'm stuck" the chosen task and the words are read together (`stuckRoute`). A task about a medicine gets no step. A task with a medicine in its text or checklist is one thing and stays out whole (`stuckTask`).

**B. Whole things, never lines.** What the app puts beside a message is one thing each: a message of a room, a hit, an earlier turn, a memory, a task with its text and list. `medicineFree` reads its original text before anything cuts, flattens or joins it, and one that names a medicine stays out whole. SQL cuts a turn of a past chat, so `wholeHit` in `chat.ts` reads that turn from the chat itself. Only a guide of Tempo's own loses just its sentence.

**The wall** (`withoutMedicineIn` in `chatWithBudget`) is the second net. It reads sentences over line breaks and takes every line that such a sentence touches. A line with a time keeps it, as "08:00 busy". In JSON each text is read by itself. The person's own words that `route` let through (`own` on the message) go out letter by letter. Only a job goes around the wall.

**C. What a model writes.** It never saw a medicine, so an answer that names one goes whole, card included, and any comes. An answer that names none stays letter by letter (`withoutMedicine`, `saysMedicine`). In a job about one "take it" and "400 mg" count too. When it names one by itself, the model is asked once more in Chat, Coach and a room (`onceMore`), in one request without a second try inside it; only then ANY comes. A card without an end or a cut answer is no reason to ask again. A ball in the person's message makes a bare כדור in the answer a ball.

**Pages.** When the page, its title or the request names a medicine there is no draft: no call and no proposal, only a card of code that says why. The request stays in its field, and no "Saved" is shown. A draft in which the model names one all the same, an empty one and a cut one are failed answers.

`DOSE_RULE` still goes into every call through `chatWithBudget`, once, and into its price.

In rooms and for a webhook Tempo's own answer takes the place of the whole reply. An outside agent still gets what the person wrote. A job page starts with the fixed sentence. The brief gets no call when Tempo itself answered, also because of an earlier message. A post over 20,000 signs is refused before anything is saved.

**Brain dump.** Code takes the sentences about a medicine out before the model is asked (`medicineSentences`, `sortDump`), and each is one card, whole and as typed: a note when the dose is not as planned, else a task without a day or a time. What does not fit into a title is left over. **Every word counts, with its repeats:** it stands in the title or the text of a card that is saved, or in the leftovers. A task whose title lacks words of its quote gets the quote as its description; an event has no text, so those words are left over. Only a lead-in of small words ("need to", "and") goes, and the number of a list. In a list without points a line that is about it by itself is one alone, so the next line stays its own thing. A line goes on with the one above when it begins small and that one began big, or in Hebrew when a full stop ends them all; not behind a full stop, and not when both name a medicine. They stay together when the lines say something else together, when one says "not", and when a name stands over two of them. A line about a medicine stays one, whatever is joined to it, and a bullet inside a line begins a new thing. A memory with a medicine is the whole message behind "remember", as one card; when that is too long nothing is kept, and the answer says so. Only a question behind it that names no medicine ("OK?") is left out, and no card comes when the request itself is a question. The part up to the first closing question says whether the fact is about a dose.

Every check reads a text through one function, `plain`: one form for each letter, a trademark sign as a space, the escapes of JSON as JSON reads them, and a Markdown mark both as nothing and as a space, each for itself.

**D. Suggest my day** never gives a time to a task that names a medicine, unless the task is to fetch one. The model that chooses gets no task with one at all. The list of cards leaves such a card out. `refusedMedicine` in `proposals.ts` stands before every way to accept a card; the card then says "Tempo does not plan medicine. Nothing was saved."

**A late answer of a webhook agent.** One agent can have several open turns, each for its own message. The callback names its turn, and the end of a turn id is a short hash of its start and its message (`newTurn` in `rooms.ts`), so the check reads the talk up to that message. A callback that names a turn must find it. Without a turn `messageId` says it, and without that every message that was put to this agent since its last answer counts, also from another agent. When nothing was asked of it, when the turn or message it names is not there, or when the talk cannot be read, nothing is posted and the agent gets 503, so it can try again.

**A new place where a model's words reach a person must call C itself**, and A when a person asks something there.

**Answers that run out of room.** `apps/web/lib/ai/cut.ts`. A cut answer ends at its last whole sentence or line, a card without an end is not shown, and an answer without words says so and is not remembered. A cut JSON is a failed answer everywhere, but it was paid for. A cut or empty rewrite of a page is a failed answer too: it must not replace the person's page.
