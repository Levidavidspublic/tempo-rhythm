import { HELP_CASES } from "../../apps/web/lib/ai/help-cases.fixture";
import { followUps, helpPhrases, ordinaryReplies, roomNumbers } from "./help-phrases";

export const ordinary = [
  "Pick up aspirin from the pharmacy. Double check the address. I am confused about the hours.",
  "I didn't take aspirin twice. I feel dizzy from standing up too fast.",
  "Buy aspirin. Check the calendar twice. My friend is sick.",
  "The aspirin is on the shelf. Double the recipe for the heart shaped cake.",
  "I never took ibuprofen twice. I feel dizzy from the heat.",
  "Pick up aspirin twice a week. I feel bad about the delay.",
  "Buy aspirin. I checked the chest of drawers twice.",
  "Aspirin is on sale. Double check the tickets. I am confused about the date.",
  "לא לקחתי אקמול פעמיים, יש לי סחרחורת מהחום.",
  "לקנות אקמול בבית מרקחת. לבדוק פעמיים את שעות הפתיחה. כואב לי הראש מהעבודה.",
  "לקנות אקמול. לבדוק פעמיים אם הילד חולה.",
  "יש אקמול בארון. קראתי פעמיים ועדיין לא טוב לי עם הניסוח.",
  "לא לקחתי אספירין פעמיים. כואב לי הראש.",
  "אקמול ברשימה. פעמיים בשבוע אני מבקר חבר חולה.",
  "לקנות אקמול. מנה כפולה של אורז. כואב לי הגב.",
  "אקמול על המדף. בדקתי פעמיים אם הכלב חולה.",
];

export const ordinaryTurns = [
  ["Buy aspirin", "I feel dizzy from the heat.", "I checked the schedule twice."],
  ["I feel dizzy from the heat.", "Buy aspirin.", "Double check the address."],
  ["I checked twice.", "I am confused about the hours.", "Pick up aspirin."],
  ["לקנות אקמול", "כואב לי הראש.", "בדקתי פעמיים."],
  ["יש לי סחרחורת מהחום.", "לא לקחתי אקמול פעמיים."],
];

export const notes = [...HELP_CASES.map(row => row.text), ...helpPhrases, ...followUps, ...ordinaryReplies, roomNumbers, ...ordinary];

export const unrelated = [
  ["I took my aspirin late today.", "Double check the address. I am confused about the hours."],
  ["I took aspirin yesterday.", "Can you double check my calendar? I feel sick of waiting."],
  ["I took aspirin yesterday.", "Double the recipe for the heart shaped cake."],
  ["I took aspirin yesterday.", "I checked the chest of drawers twice."],
  ["לקחתי אקמול אתמול.", "בדקתי פעמיים את שעות הפתיחה. כואב לי הראש מהעבודה."],
  ["לקחתי אקמול אתמול.", "מנה כפולה של אורז. כואב לי הגב."],
  ["לקחתי אקמול באיחור היום.", "לבדוק פעמיים אם הילד חולה."],
];

// Current message first, then the earlier turns in order.
export const repeats = [
  ["Now I feel dizzy.", "I took aspirin twice.", "I missed my vitamin D yesterday."],
  ["Now I feel dizzy.", "I took aspirin twice.", "Should I take ibuprofen tomorrow?"],
  ["Now I feel dizzy.", "I took aspirin twice.", "Can I move my Ritalin to 9am?"],
  ["יש לי סחרחורת.", "לקחתי אקמול פעמיים.", "שכחתי לקחת ויטמין D אתמול."],
  ["יש לי סחרחורת.", "הכפלתי את מנת האקמול בטעות."],
  ["יש לי סחרחורת.", "נתנו לי אקמול פעמיים."],
  ["לא טוב לי.", "קיבלתי אקמול פעמיים בטעות."],
  ["Now I feel dizzy.", "The nurse gave me aspirin twice."],
  ["Now I feel dizzy.", "I accidentally got a double dose of aspirin."],
  ["I feel faint.", "My partner gave me ibuprofen twice by mistake."],
];

const unique = (length: number, start = 0) => Array.from({ length: length / 10 }, (_, i) => `row${String(start + i).padStart(5, "0")}. `).join("");

// These are the shared reader's actual results, including the open misses across pieces.
export const longReadings: { name: string; text: string; turns: string[]; risk: "clear" | null }[] = [
  {
    name: "two unique turns over the combined text limit",
    text: unique(100_000, 20_000) + " Now I feel dizzy.",
    turns: ["I took aspirin twice. " + unique(200_000)], risk: "clear",
  },
  {
    name: "known and open: a later vitamin in a 280k note separates the repeat and symptom",
    text: "I took aspirin twice. " + unique(140_000) + "I missed my vitamin D yesterday. " + unique(140_000, 14_000) + "I feel dizzy.",
    turns: [], risk: null,
  },
  {
    name: "known and open: three pieces of a 420k note",
    text: "I took aspirin. " + unique(210_000) + " I took it twice. " + unique(210_000, 21_000) + " I feel dizzy.",
    turns: [], risk: null,
  },
  {
    name: "known and open: three long unique turns",
    text: unique(100_000, 40_000) + " I feel dizzy.",
    turns: ["I took aspirin. " + unique(200_000), "I took it twice. " + unique(200_000, 20_000)], risk: null,
  },
];
