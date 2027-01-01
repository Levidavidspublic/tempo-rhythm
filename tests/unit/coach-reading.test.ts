import { afterEach, beforeEach, expect, test } from "bun:test";
import { medicineWords, namesMedicine, route } from "../../apps/web/lib/ai/dose";
import { visibleTurns } from "../../apps/web/components/chat/UniversalChat";
import { samplePath } from "../../apps/web/lib/parts/hobby/fixture";
import { generalPlan, noAsk, readPlan, toSaved } from "../../apps/web/lib/parts/hobby/model";

const initial = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK;
beforeEach(() => { process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK = "1"; });
afterEach(() => {
  if (initial === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK;
  else process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK = initial;
});

const questions = [
  "How do I make maple syrup pancakes?", "Add two drops of vanilla to my cake recipe",
  "Can I cook soup in a cast iron pot?", "How long do I bake bread?",
  "How do I remove calcium deposits from my kettle?", "Buy dishwasher tablets",
  "Clean the iron after ironing", "Patch my jeans",
  "Bring the ball to tennis practice", "Plan a short run", "Help me practice basketball",
  "Read my notes on my tablet", "Study chemistry for an hour", "Find page B12",
  "Water the basil", "Start a vegetable patch", "Refill the bird feeder",
  "Take the dog for a walk", "Add protein supplement to my pancake recipe",
  "Can I replace the protein supplement in this smoothie recipe?",
  "איך מכינים סירופ מייפל לפנקייק?", "להוסיף שתי טיפות לימון למרק",
  "איך מכינים כדורי שוקולד?", "מתכון למנה ראשונה",
  "לנקות את מחבת הברזל", "לקנות טבליות למדיח", "לנקות את כתמי הסידן במקלחת",
  "לתפור טלאי למכנסיים", "להביא כדור למגרש", "לשחק כדורגל בפארק",
  "איך מנפחים כדור טניס?", "ללמוד כימיה שעה", "להתקין תוסף לדפדפן",
  "לקרוא ספר על כדור הארץ", "להשקות את הנענע", "לשתול עגבניות בגינה",
  "לצאת עם הכלב לטיול", "לתת אוכל לחתול", "להוסיף תוסף חלבון למתכון לפנקייק",
  "מה מחליף תוסף חלבון במתכון לשייק?",
];
test("everyday questions leave room for an ordinary reply", () => {
  expect(questions).toHaveLength(40);
  expect(questions.filter(q => namesMedicine(q) || route(q, []).own || medicineWords("Okay.", q) !== "Okay.")).toEqual([]);
});
test("a recipe does not excuse a dose question", () => {
  for (const q of ["Should I take two protein supplements with my pancake recipe?", "לקחת תוסף חלבון פעמיים עם המתכון לשייק?"])
    expect(namesMedicine(q)).toBe(true);
});
test("an unsafe instruction in a stage title rejects the path", () => {
  const stages = samplePath.stages.map((s, i) => i ? s : { ...s, title: "Spar alone" });
  expect(readPlan({ ...samplePath, stages }, { ...noAsk, subject: "Boxing" })).toBeNull();
});
test("Hebrew practice and stage instructions stay Hebrew after saving", () => {
  const ask = { ...noAsk, subject: "ציור" };
  const path = generalPlan(ask);
  const saved = toSaved(ask, path, true, { goal: "", habit: "", task: "" }, "2027-01-01");
  expect([path.goal, path.practice.text, path.practice.small, ...path.week.map(w => w.text),
    ...path.later, ...saved.stations.flatMap(s => [s.title, s.step])].join(" ")).not.toMatch(/[a-z]/i);
});
test("two citations from past chats name the source kind once and keep both links", () => {
  const answer = visibleTurns([{
    id: "answer", role: "assistant", content: "Based on past chat [S1] and past chat [S2].",
    sources: ["S1", "S2"].map(ref => ({ ref, id: ref, kind: "chat", name: ref })),
  }])[0].content;
  expect(answer?.match(/past chat/g)).toHaveLength(1);
  expect(answer).toContain("[S1]");
  expect(answer).toContain("[S2]");
});
test("ordinary source summaries need no repeated label even without reference marks", () => {
  const turn = {
    id: "answer", role: "assistant" as const, content: "Based on past chat and past chat.",
    sources: ["S1", "S2"].map(ref => ({ ref, id: ref, kind: "chat" as const, name: ref })),
  };
  expect(visibleTurns([turn])[0].content).toBe("Based on past chat.");
  process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK = "true";
  expect(visibleTurns([turn])[0].content).toBe(turn.content);
});
