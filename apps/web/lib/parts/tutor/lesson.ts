import type { Model, Source, Step } from "./ports";

export const subjects = ["Fractions", "Percentages"];
const fractions: Step[] = [
  {
    title: "Equal parts", explain: "A fraction starts with a whole split into equal parts. The bottom number counts all the parts.",
    board: "■ □ □ □   =   1/4", short: "Bottom = all the parts.",
    example: "Cut an apple into 4 equal slices. One slice is a quarter.",
    hint: "Imagine folding paper in half and then in half again. Unfold it and count every space, even the empty ones.",
    question: "In 1/4, how many equal parts make the whole?", answer: "4",
  },
  {
    title: "Parts you take", explain: "The top number counts the parts you take. Here three parts are dark.",
    board: "■ ■ ■ □   =   3/4", short: "Top = parts you take.",
    example: "Keep 2 of 5 equal pieces of toast. Your share is 2/5.",
    hint: "Cover the empty square. Count only the dark ones, one tap at a time.",
    question: "In 3/4, how many parts do you take?", answer: "3",
  },
  {
    title: "Same amount", explain: "Split each piece in two. The count changes but the amount stays the same.",
    board: "■ □   =   ■ ■ □ □", short: "Two quarters make a half.",
    example: "Half a sandwich fills the same plate space as two quarters.",
    hint: "Draw a line down the middle of four squares. Count the squares on the left.",
    question: "How many quarters make one half?", answer: "2",
  },
];
const percentages: Step[] = [
  {
    title: "Out of a hundred", explain: "Percent means out of 100. Each of these ten bars stands for 10 out of 100.",
    board: "■ ■ □ □ □ □ □ □ □ □", short: "20% means 20 in 100.",
    example: "If 30 of 100 seats are full, the room is 30% full.",
    hint: "Picture 100 coins in ten stacks. Take two stacks of ten and add them.",
    question: "How many is 20% of 100?", answer: "20",
  },
  {
    title: "Find half", explain: "50 out of 100 is half. To find 50%, share equally between two people.",
    board: "● ● ● ●  |  ○ ○ ○ ○", short: "50% = half.",
    example: "50% of 6 is 3.", hint: "Deal eight cards to two people, one at a time. Count one hand.",
    question: "How many is 50% of 8?", answer: "4",
  },
  {
    title: "Find a quarter", explain: "25% is one quarter. Take half, then half again.",
    board: "12  →  6  →  3", short: "25% = half of half.",
    example: "25% of 20 is 5.", hint: "Put twelve beads in four equal rows. Count one row.",
    question: "How many is 25% of 12?", answer: "3",
  },
];

// Quote exact spans. Never interpret instructions, links or markup in a note.
function recall(source: Source) {
  const steps: Step[] = [];
  for (const [line, text] of source.text.split("\n").entries()) {
    for (const match of text.matchAll(/(?:[^.!?。！？]|(?<=\d)\.(?=\d))+[.!?。！？]?/gu)) {
      const quote = match[0].trim();
      const words = [...quote.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
      if (words.length < 2 || quote.length > 150) continue;
      const word = words.reduce((a,b) => a[0].length >= b[0].length ? a : b);
      const answer = word[0];
      const blank = quote.slice(0,word.index) + "____" + quote.slice(word.index! + answer.length);
      steps.push({
        title: "Recall " + (steps.length + 1), explain: quote, board: blank,
        short: "Find the missing word.", example: quote.replace(answer, "【" + answer + "】"),
        hint: "Look for a word starting with “" + Array.from(answer)[0] + "”. Read the words beside the gap.",
        question: "Fill the gap · " + blank, answer,
        place: source.title + " · line " + (line + 1),
      });
      if (steps.length === 3) return steps;
    }
  }
  return steps;
}
export const model: Model = (topic, source) => source ? recall(source)
  : topic === subjects[0] ? fractions : topic === subjects[1] ? percentages : [];
export function matches(step: Step, value: string) {
  const normalize = (s: string) => s.trim().normalize("NFC").toLowerCase();
  const numbers = ["zero","one","two","three","four","five"];
  return normalize(value) === normalize(step.answer) ||
    (!step.place && (normalize(value) === numbers[Number(step.answer)] ||
      (step === percentages[0] && ["twenty", "20%"].includes(normalize(value))) ||
      (step === fractions[0] && normalize(value) === "4 parts")));
}
export function path(steps: Step[], known: boolean, probe: string) {
  return known && steps.length > 1 && matches(steps[0], probe) ? steps.slice(1) : steps;
}
export function proof(topic: string, step: Step, answer: string, next?: Step) {
  return {
    title: "Tutor · " + topic,
    body: [step.place ?? "No source", step.question, "My answer · " + answer,
      "Next · " + (matches(step, answer) ? next?.title ?? "Review" : step.title)].join("\n"),
  };
}
