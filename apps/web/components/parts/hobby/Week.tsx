import { answers, type WeekAnswer } from "@/lib/parts/hobby/model";
import { Button } from "../../flow/ui";

/** One question, whenever the person is back. However long it was, it is one question and one next week. */
export function WeekQuestion({ busy, answer, he }: { he?: boolean; busy: boolean; answer: (answer: WeekAnswer) => void }) {
  const label = he ? "איך היה השבוע?" : "How was this week?";
  const options = he ? { easy: "קל מדי", right: "בדיוק מתאים", much: "יותר מדי" } : answers;
  return (
    <fieldset className="hobby-question" aria-label={label}>
      <p><b>{label}</b> {he ? "התשובה תשנה רק את השבוע הבא." : "Your answer changes only the next one."}</p>
      <div className="line">
        {(Object.keys(answers) as WeekAnswer[]).map((key) => (
          <Button key={key} disabled={busy} disabledReason="" onClick={() => answer(key)}>{options[key]}</Button>
        ))}
      </div>
      {busy && <output>{he ? "מכינים את השבוע הבא…" : "Making next week…"}</output>}
    </fieldset>
  );
}
