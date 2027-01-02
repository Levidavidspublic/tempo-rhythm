// The tours: plain lists of steps. The figure reads them on the screen, and a film script presses the same
// steps through scripts/walk/tour-runner.ts. Nothing here presses anything for a person.
export type Words = { en: string; he: string };
/** A button or a field by its role and its name, as a screen reader finds it. */
export type Target = { role: "button" | "textbox"; name: string | RegExp; last?: true };
export type Done =
  | { when: "page"; path: string }
  | { when: "tap" }
  /** `fresh`: one more than there were at the start of the step. */
  | { when: "appears"; what: Target; fresh?: true }
  | { when: "gone"; what: Target };
export type Step = {
  /** Where this step happens. The first step of a tour starts anywhere. */
  page?: string;
  /** The first one that is on the screen gets the ring. A phone and a computer can have different ones. */
  at: readonly Target[];
  /** When the field has words, the ring moves here. */
  after?: Target;
  say: Words;
  done: Done;
  /** What a film script writes in the field. */
  sample?: Words;
};
export type Tour = { id: string; name: Words; steps: readonly Step[] };

const message: Target = { role: "textbox", name: "Message" };
const habit: Target = { role: "textbox", name: "Habit" };
const aloud: Target = { role: "button", name: /^(Read aloud|הקראה בקול)$/, last: true };
const plan: Target = { role: "button", name: /^Add to plan \(\d+\)$/ };

export const tours: readonly Tour[] = [
  {
    id: "thought",
    name: { en: "Turn a thought into a task", he: "להפוך מחשבה למשימה" },
    steps: [
      {
        at: [{ role: "button", name: "Empty your head" }, { role: "button", name: "Brain dump" }, { role: "button", name: "More" }],
        say: { en: "Tap here. This is the place for whatever is in your head.", he: "אפשר ללחוץ כאן. זה המקום לכל מה שבראש." },
        done: { when: "page", path: "/brain-dump" },
      },
      {
        page: "/brain-dump",
        at: [{ role: "textbox", name: "What’s on your mind?" }],
        after: { role: "button", name: "Review tasks" },
        say: { en: "Write one thought, any way you like. Then tap Review tasks.", he: "כותבים מחשבה אחת, איך שנוח. אחר כך לוחצים על Review tasks." },
        done: { when: "appears", what: plan },
        sample: { en: "Call the library about the book", he: "להתקשר לספרייה בקשר לספר" },
      },
      {
        page: "/brain-dump",
        at: [plan],
        say: { en: "Tap here, and your thought is a task.", he: "לחיצה כאן, והמחשבה היא משימה." },
        done: { when: "page", path: "/tasks" },
      },
    ],
  },
  {
    id: "habit",
    name: { en: "Make a small habit", he: "ליצור הרגל קטן" },
    steps: [
      {
        at: [{ role: "button", name: "Habits" }, { role: "button", name: "More" }],
        say: { en: "Tap here to get to Habits.", he: "לחיצה כאן מובילה להרגלים." },
        done: { when: "page", path: "/habits" },
      },
      {
        page: "/habits",
        at: [{ role: "button", name: "New habit" }, { role: "button", name: "+ New" }],
        say: { en: "Tap here to start a new one.", he: "לחיצה כאן פותחת הרגל חדש." },
        done: { when: "appears", what: habit },
      },
      {
        page: "/habits",
        at: [habit],
        after: { role: "button", name: "Add habit" },
        say: {
          en: "Name the small version, one that works on a tired day. Like: one glass of water. Then tap Add habit.",
          he: "כותבים את הגרסה הקטנה, כזו שמתאימה גם ליום עייף. למשל: כוס מים אחת. אחר כך לוחצים על Add habit.",
        },
        done: { when: "gone", what: habit },
        sample: { en: "One glass of water", he: "כוס מים אחת" },
      },
      {
        page: "/habits",
        at: [{ role: "button", name: / (Did it|\+ 1|Start)$/, last: true }],
        say: { en: "Do the small version now, if you like. Then tap here.", he: "אפשר לעשות עכשיו את הגרסה הקטנה, ואז ללחוץ כאן." },
        done: { when: "tap" },
      },
    ],
  },
  {
    id: "coach",
    name: { en: "Ask the Coach and hear the answer", he: "לשאול את המאמן ולשמוע את התשובה" },
    steps: [
      {
        at: [{ role: "button", name: "Coach panel" }],
        say: { en: "Tap here to open the Coach.", he: "לחיצה כאן פותחת את המאמן." },
        done: { when: "appears", what: message },
      },
      {
        at: [message],
        after: { role: "button", name: "Send" },
        say: { en: "Write a question. Then tap Send and wait for the answer.", he: "כותבים שאלה, לוחצים על Send ומחכים לתשובה." },
        done: { when: "appears", what: aloud, fresh: true },
        sample: { en: "What is a good first step for a messy desk?", he: "מה צעד ראשון טוב לשולחן מבולגן?" },
      },
      {
        at: [aloud],
        say: { en: "Tap here to hear it. Tap again to stop.", he: "לחיצה כאן מקריאה את התשובה. לחיצה נוספת עוצרת." },
        done: { when: "tap" },
      },
    ],
  },
];
// The next brick guides in a shared tab or another program. It gets its own file beside this one and brings its own
// way to find a place on the picture. The list of steps above stays as it is.
