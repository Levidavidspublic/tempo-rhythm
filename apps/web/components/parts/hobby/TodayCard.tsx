import { useEffect, useState } from "react";
import { type Entry, nextItem, type WeekAnswer, weekOver } from "@/lib/parts/hobby/model";
import { Card } from "@/components/ui/card";
import { Button, useFlow } from "../../flow/ui";
import { nextWeek, readPaths, savePath } from "./client";
import { WeekQuestion } from "./Week";
import "./hobby.css";

/** From the second day: the next small thing of one path, or the one question of the week. Else nothing. */
export default function TodayCard() {
  const { uid, day, go } = useFlow();
  const [paths, set] = useState<Entry[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    // Today is complete without this card.
    readPaths(uid).then((items) => live && set(items), () => {});
    return () => { live = false; };
  }, [uid]);
  const entry = paths.find(({ content }) => content.hobby.began < day && (weekOver(content.hobby.week, day) || nextItem(content)));
  if (!entry) return null;
  const { content } = entry;
  const next = nextItem(content);
  function keep(write: Promise<Entry[]>) {
    wait(true);
    fail(false);
    write.then(set, () => { fail(true); return readPaths(uid).then(set, () => {}); }).finally(() => wait(false));
  }
  return (
    <Card className="hobby-today gap-3 px-4 py-3.5">
      <h2 dir="auto">{content.hobby.subject}</h2>
      {weekOver(content.hobby.week, day) ? (
        <WeekQuestion busy={busy} answer={(word: WeekAnswer) => keep(nextWeek(uid, entry, word, day))} />
      ) : next && <p><bdi>{next.text}</bdi> <small>{next.minutes} min</small></p>}
      {error && <p role="alert">It was not saved. Try again.</p>}
      <div className="line">
        {!weekOver(content.hobby.week, day) && (
          <Button disabled={busy} disabledReason="" onClick={() => {
            const items = content.hobby.week.items.map((s) => (s === next ? { ...s, done: true } : s));
            keep(savePath(uid, entry.id, { ...content, hobby: { ...content.hobby, week: { ...content.hobby.week, items } } }, entry.revision));
          }}>Done</Button>
        )}
        <Button className="link" onClick={() => go("hobby" as Parameters<typeof go>[0])}>Open the path</Button>
      </div>
    </Card>
  );
}
