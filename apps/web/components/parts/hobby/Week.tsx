import { answers, type WeekAnswer } from "@/lib/parts/hobby/model";
import { Button } from "../../flow/ui";

/** One question, whenever the person is back. However long it was, it is one question and one next week. */
export function WeekQuestion({ busy, answer }: { busy: boolean; answer: (answer: WeekAnswer) => void }) {
  return (
    <div className="hobby-question" role="group" aria-label="How was this week?">
      <p><b>How was this week?</b> Your answer changes only the next one.</p>
      <div className="line">
        {(Object.keys(answers) as WeekAnswer[]).map((key) => (
          <Button key={key} disabled={busy} disabledReason="" onClick={() => answer(key)}>{answers[key]}</Button>
        ))}
      </div>
      {busy && <output>Making next week…</output>}
    </div>
  );
}
