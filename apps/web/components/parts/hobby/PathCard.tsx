import type { ReactNode } from "react";
import { GENERAL, safety, type Saved } from "@/lib/parts/hobby/model";
import { Card } from "@/components/ui/card";
import { Button } from "../../flow/ui";



/** The path, before the yes and after it. Without `save` nothing can be ticked. */
export function PathCard({ value, syllabus = "", first, save }: {
  value: Saved;
  syllabus?: string;
  /** What stands in the big card at the top. */
  first: ReactNode;
  save?: (next: Saved) => void;
}) {
  const { hobby, stations } = value;
  const he = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && /[א-ת]/.test(hobby.subject || value.goal);
  const time = (n: number) => he ? `${n} דקות` : `${n} min`;
  const now = stations.findIndex((s) => !s.done);
  const warn = safety(hobby.subject, {
    goal: value.goal, today: hobby.today, practice: hobby.practice, week: hobby.week.items,
    stages: stations.map((s) => ({ title: s.title, make: s.step, moveOn: "", from: null })),
  }, syllabus);
  return (
    <>
      <h2 dir="auto">{value.goal}</h2>
      {hobby.narrowed && <p dir="auto">{hobby.narrowed}</p>}
      <Card className="hobby-first gap-3 px-4 py-4">{first}</Card>
      {warn.map((line) => <p key={line} className="hobby-safe" dir="auto">{line}</p>)}
      <section>
        <h3>{he ? "כל יום, " : "Every day, "}{time(hobby.practice.minutes)}</h3>
        <p dir="auto">{hobby.practice.text}</p>
        <p className="quiet">{he ? "ביום קשה, שתי דקות — " : "On a bad day, 2 min: "}<bdi>{hobby.practice.small}</bdi></p>
      </section>
      <section>
        <h3>{he ? "השבוע" : save ? "This week" : "This week, one at a time"}</h3>
        <ol className="hobby-week">
          {hobby.week.items.map((item, i) => (
            <li key={i} data-done={item.done || undefined}>
              <span><bdi>{item.text}</bdi> <small>{time(item.minutes)}</small></span>
              {save && (
                <Button aria-label={(he ? item.done ? "לפתוח שוב — " : "סיימתי — " : item.done ? "Open again: " : "Done: ") + item.text} onClick={() => save({
                  ...value,
                  hobby: { ...hobby, week: { ...hobby.week, items: hobby.week.items.map((s, n) => (n === i ? { ...s, done: !s.done } : s)) } },
                })}>{he ? item.done ? "לפתוח שוב" : "סיימתי" : item.done ? "Open again" : "Done"}</Button>
              )}
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h3>{he ? "הדרך" : "The road"}</h3>
        <ol className="hobby-road">
          {stations.map((s, i) => (
            <li key={i}>
              <details open={i === now}>
                <summary><bdi>{s.title}</bdi>{s.done && <small> · {he ? "הושלם" : "Done"}</small>}{i === now && save && <small> · {he ? "כאן אתם נמצאים" : "You are here"}</small>}</summary>
                {s.step.split("\n").map((line) => <p key={line} dir="auto">{line}</p>)}
                {save && (
                  <Button className="h-auto min-h-11 whitespace-normal" onClick={() => save({ ...value, stations: stations.map((row, n) => (n === i ? { ...row, done: !row.done } : row)) })}>
                    {he ? s.done ? "לפתוח את השלב שוב" : "אפשר להמשיך" : s.done ? "Open this stage again" : "I can do this, move on"}
                  </Button>
                )}
              </details>
            </li>
          ))}
        </ol>
      </section>
      {hobby.later.length > 0 && (
        <details>
          <summary>{he ? "עוד לא" : "Not yet"}</summary>
          <ul>{hobby.later.map((line) => <li key={line} dir="auto">{line}</li>)}</ul>
        </details>
      )}
      <details>
        <summary>{he ? "מה צריך להכין" : "What to get"}</summary>
        {hobby.buy.length ? (
          <ul>{hobby.buy.map((b) => <li key={b.item}><b dir="auto">{b.item}</b><br /><bdi>{b.first}</bdi></li>)}</ul>
        ) : <p>{he ? "כרגע שום דבר. התחילו עם מה שיש." : "Nothing for now. Begin with what you have."}</p>}
      </details>
      {(hobby.general || !hobby.sourced) && <p className="quiet">{he ? "זהו מסלול כללי. כדאי לבדוק אותו עם מורה או מועדון." : GENERAL}</p>}
    </>
  );
}
