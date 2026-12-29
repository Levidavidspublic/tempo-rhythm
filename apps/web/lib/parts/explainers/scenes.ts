export const moves = [
  "split",
  "grow",
  "cycle",
  "zoom",
  "orbit",
  "pour",
  "balance",
  "sort",
  "fill",
  "compare",
] as const;
export type Move = (typeof moves)[number];
export type Step = { label: string; words: string; seconds: number };
export type Scene = { title: string; move: Move; source: string; url: string; steps: Step[] };

function fields(value: unknown, keys: string): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join(" ") === keys
  );
}
function line(value: unknown, max: number): value is string {
  return (
    typeof value === "string" && !!value.trim() && value.length <= max && !/\p{Cc}/u.test(value)
  );
}
// Four key pictures per movement. Only reviewed lesson data reaches the player.
export function parseScene(json: string): Scene {
  const s: unknown = JSON.parse(json);
  if (
    !fields(s, "move source steps title url") ||
    !moves.some((m) => m === s.move) ||
    !line(s.title, 60) ||
    !line(s.source, 100) ||
    !line(s.url, 300) ||
    new URL(s.url).protocol !== "https:" ||
    !Array.isArray(s.steps) ||
    s.steps.length !== 4 ||
    !s.steps.every(
      (t) =>
        fields(t, "label seconds words") &&
        line(t.words, 100) &&
        line(t.label, 18) &&
        typeof t.seconds === "number" &&
        Number.isInteger(t.seconds) &&
        t.seconds >= 3 &&
        t.seconds <= 30
    )
  )
    throw new Error("Invalid scene");
  const duration = s.steps.reduce((n, t) => n + t.seconds, 0);
  if (duration < 20 || duration > 90) throw new Error("Expected 20 to 90 seconds");
  return s as Scene;
}
const math = "https://openstax.org/books/prealgebra/pages/";
function lesson(
  move: Move,
  title: string,
  source: string,
  url: string,
  ...lines: [string, string][]
) {
  return parseScene(
    JSON.stringify({
      move,
      title,
      source,
      url,
      steps: lines.map(([label, words]) => ({ label, words, seconds: 6 })),
    })
  );
}
export const scenes = [
  lesson(
    "split",
    "What is a fraction?",
    "OpenStax · Visualize Fractions",
    math + "4-1-visualize-fractions",
    ["One whole", "Imagine a round cake. The full circle is one whole."],
    ["Two halves", "Divide it down the middle into two equal parts."],
    ["Four quarters", "Divide each half in two. Now you have four equal pieces."],
    ["1 / 4", "Take one piece. One out of four equal pieces is one quarter."]
  ),
  lesson(
    "grow",
    "How a loan works",
    "CFPB · Interest and APR",
    "https://www.consumerfinance.gov/ask-cfpb/what-is-the-difference-between-a-loan-interest-rate-and-the-apr-en-733/",
    ["$100", "Imagine borrowing 100 dollars for a year."],
    ["5% of $100", "The lender charges five percent simple interest for that year."],
    ["+$5", "That adds five dollars to the amount you borrowed."],
    ["$105", "With no fees or earlier payments, you repay 105 dollars at the end."]
  ),
  lesson(
    "cycle",
    "Why sleep helps memory",
    "NIH · Sleep On It",
    "https://newsinhealth.nih.gov/2013/04/sleep-it",
    ["Learn", "You learn a new word in the afternoon."],
    ["Rest", "At night you fall asleep. Your brain keeps working."],
    ["Strengthen", "During sleep your brain can strengthen that new memory."],
    ["Recall", "In the morning the word may be easier to remember."]
  ),
  lesson(
    "zoom",
    "A plan in small steps",
    "Kent Community Health NHS · Learner tips",
    "https://www.kentcht.nhs.uk/service/community-paediatrics-resource-hub/adhd-learners-tips/",
    ["Pack a bag", "Packing for tomorrow can feel like one big job."],
    ["Choose a part", "Pick one part of the job. Start with your water bottle."],
    ["Find the bottle", "Make that smaller still. Find the bottle on the shelf."],
    ["Fill it", "Now fill the bottle. You can decide what comes next."]
  ),
  lesson(
    "orbit",
    "A trip around Earth",
    "NASA · Moon Facts",
    "https://science.nasa.gov/moon/facts/",
    ["Earth and Moon", "The small dot stands for the Moon. Earth is in the middle."],
    ["A third", "The Moon travels around Earth. Here it has gone a third of the way."],
    ["Two thirds", "Now it has covered two thirds of the path in our picture."],
    ["About 27 days", "One trip around Earth takes the Moon about 27 days."]
  ),
  lesson(
    "pour",
    "How much is a litre?",
    "OpenStax · Systems of Measurement",
    "https://openstax.org/books/prealgebra-2e/pages/7-5-systems-of-measurement",
    ["250 mL", "Pour one cup of 250 millilitres into an empty jug."],
    ["500 mL", "Add the same amount again. The jug holds half a litre now."],
    ["750 mL", "A third cup brings the amount to 750 millilitres."],
    ["1 litre", "Four cups of this size make 1,000 millilitres. That is one litre."]
  ),
  lesson(
    "balance",
    "Keeping both sides equal",
    "OpenStax · Properties of Equality",
    math + "8-1-solve-equations-using-the-subtraction-and-addition-properties-of-equality",
    ["1 = 1", "Start with one identical stone on each side."],
    ["2 > 1", "Add one on the left. That side tips down."],
    ["2 = 2", "Add one on the right. The two sides balance again."],
    ["3 = 3", "Add one to each side together. The weight stays equal."]
  ),
  lesson(
    "sort",
    "Putting numbers in order",
    "OpenStax · Decimals",
    math + "5-1-decimals",
    ["3, 1, 2", "Look at these three numbers. Which is smallest?"],
    ["1 first", "One is smallest. Move it to the start."],
    ["2 next", "Two is smaller than three. Put it after one."],
    ["1 < 2 < 3", "Read from left to right. Each number is larger than the last."]
  ),
  lesson(
    "fill",
    "What does percent mean?",
    "OpenStax · Understand Percent",
    "https://openstax.org/books/prealgebra-2e/pages/6-1-understand-percent",
    ["25%", "Percent means out of a hundred. Here 25 squares are dark."],
    ["50%", "Colour 25 more. Half the squares are dark now."],
    ["75%", "Another 25 makes 75 out of a hundred. That is three quarters."],
    ["100%", "All the squares are dark. That is a hundred percent."]
  ),
  lesson(
    "compare",
    "Two ways to show half",
    "OpenStax · Visualize Fractions",
    math + "4-1-visualize-fractions",
    ["Equal lengths", "Start with two strips of paper of the same length."],
    ["1 / 2", "Fold the top strip in half. Colour one of the two parts."],
    ["2 / 4", "Fold the other into four equal parts. Colour two of them."],
    ["1/2 = 2/4", "The coloured lengths match. Two quarters equal one half."]
  ),
];

// Deterministic substitute for a future lesson selector. No prompts or model calls.
export function example(move: Move) {
  return scenes.find((s) => s.move === move) ?? scenes[0];
}
