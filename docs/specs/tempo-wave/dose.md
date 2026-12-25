# Tempo never says what to do with a medicine

Code: `apps/web/lib/ai/dose.ts`. It may be too careful. It may not be clever: a new exemption is a new hole.

**The rule for the model.** `DOSE_RULE` goes into every call through `chatWithBudget`, once, and into its price.

**A. The person's words decide, before a model is asked.** `doseTalk(said, earlier)` reads only what the person wrote.

- `emergency` (too many, too much, a whole box, an overdose, a double dose while feeling ill): the emergency numbers of the help panel, and nothing else. "I took too much" and "I swallowed the whole box" need no word for a medicine.
- `dose` (a medicine word with late, missed, forgot, skip, twice, two, stop, change, now, "should I take"): the fixed sentence once, then "I can help with the rest of your day. What else is on it?" In a message of up to 12 words the two need not stand in one sentence. After such a talk, a next message of up to 3 words with now, it, that, take or skip counts too.
- A question about taking is `dose` too: one sentence that names a medicine, holds an asking word (how much, how often, how long between, what dose, when, can I, "is 400 mg enough"), and speaks of taking, of an amount with its unit, or of the next one.
- Also `dose`: the person says that the time of a medicine has passed, moves a dose to another time or day, or asks when it is best.
- `ownAnswer` turns it around: a message that names a medicine is answered here, always, in this order: help (too much, or a whole box or bottle that somebody took), the fixed sentence, the `keep` line (only to remind, add, put, note or schedule), and for everything else the `any` line. A model is asked only when every sentence with a medicine is one of the `OPEN` or `FETCHING` kinds (a plan, a routine, a list, what first, remembering, where it is, buying, the pharmacy, an appointment) or plainly says that they take or have it beside one of these, and none speaks of an effect.
- In "I'm stuck" the chosen task and the words are read together before anything is decided.
- What the person asks Tempo to do ("can you remind me", add, put, plan, list) is no such question, unless it asks how much. A tablet or כדור counts only beside a word about taking, a dose or another medicine word: it can be a computer or a ball.
- An errand or a reminder is neither, when the message begins with it, is no question, and says nothing of a dose that is not as planned.
- The Hebrew word for a dose is also a dish. It counts beside a word about taking.

Chat, Coach and "I'm stuck" then ask no model. Tempo's own agent in a room is not asked either. In "I'm stuck" an ordinary request asks for a step as always; only a chosen task about a medicine gets none. In "I'm stuck" the answer has `alone: true`, and the screen shows no step title, no minutes and no next step. In rooms and for a webhook the same answer takes the place of the whole reply. A job page starts with the fixed sentence. In a brain dump such a line is always a note, found by code and not by the model.

**B. What a model wrote and names a medicine goes.** `withoutMedicine` for a text, `saysMedicine` for one title, step, reason or memory. The whole sentence, list line, table or card goes. In a talk about a medicine "take it", "skip that one", "wait two hours" go too, and so do "take 1" and "take 400 mg"; "take 10 minutes" stays. So do an amount with its unit ("400 mg is enough") and an interval beside taking ("every 6 hours"). There is no exemption for errands or for other people.

One thing may stay: a sentence that only sends the person to the leaflet, the pharmacist or the doctor. Their own words in a sentence are no exception.

In a routine, a list or a plan that they asked for with the medicine in it, or in the sentence before, a step about it becomes their own word ("my medication"), each word once; "medication with breakfast" becomes two steps. Any other step goes with what stands under it, and the numbers close up. A list with a medicine is one thing with the line above it: a line with only a time, a number, "another" or "skip" goes ("Every day at 9:"), "Breakfast at 9" stays. A card is one text with its title: one bad text and it goes. What leans on something that went goes too ("That's important.", "Then …").

A tablet or כדור in a model's text is a medicine only in a talk about a medicine, or beside take, swallow, dose or mg. Otherwise it is a computer or a ball.

The person's own words stay. On a page: every line that the page had before, letter by letter, set aside before anything is read. In a brain dump the place of the quote decides, never the title of the model: when the quote touches a sentence that names a medicine, the card is that whole sentence as typed, and covers only it. Everything else that was quoted lands on another card or in what is left. A kept memory about a medicine is all sentences of the message that name one, in one row. One function says what a sentence is (`sentencesOf`). A note follows the same rule, but grows to all whole sentences that its quote touches; its title is the first one that names a medicine. A row for a sentence that is on a card already, also on an automatic note, adds nothing. A page draft that lost lines says so in its reason, never on the page.

Every check reads a text through one function, `plain`: one form for each letter, a trademark sign as a space, the escapes of JSON as JSON reads them, and a Markdown mark both as nothing and as a space, each for itself.

Nothing left: one line, "I leave your medicine to you and your doctor."

**C. Suggest my day** never gives a time to a task that names a medicine, unless the task is to fetch one. The list of cards leaves such a card out. `refusedMedicine` in `proposals.ts` stands before every way to accept a card; the card then says "Tempo does not plan medicine. Nothing was saved."

**Times in a brain dump.** One question: does the person's sentence hold a digit, noon, midnight, or an hour in words? Then day and time stay as the model gave them, and the person sees the card, with their own sentence as its title, before anything is saved. If not, there is no time.

**A late answer of a webhook agent.** One agent can have several open turns, each for its own message. The callback names its turn, and the end of a turn id is a short hash of its start and its message (`newTurn` in `rooms.ts`), so the check reads the talk up to that message. A callback that names a turn must find it. Without a turn `messageId` says it, and without that every message that was put to this agent since its last answer counts, also from another agent. When nothing was asked of it, when the turn or message it names is not there, or when the talk cannot be read, nothing is posted and the agent gets 503, so it can try again.

**A new place where a model's words reach a person must call B itself**, and A when a person asks something there.

**Answers that run out of room.** `apps/web/lib/ai/cut.ts`. A cut answer ends at its last whole sentence or line, a card without an end is not shown, and an answer without words says so and is not remembered. A cut JSON is a failed answer everywhere, but it was paid for. A cut or empty rewrite of a page is a failed answer too: it must not replace the person's page.
