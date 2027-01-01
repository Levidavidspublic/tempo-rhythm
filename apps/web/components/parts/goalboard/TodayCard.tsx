"use client";

import { useEffect, useState } from "react";
import { Button, useFlow } from "@/components/flow/ui";
import { Card } from "@/components/ui/card";
import type { Board } from "@/lib/parts/goalboard/types";
import { hidden } from "@/lib/parts/play/device";
import { StartStep } from "./Board";
import { ask, chooseToday, partOn, progressWords, todayGoal } from "./client";

/**
 * One goal on Today, the one the person chose on its dashboard. `small`: this is a small day, also when
 * the full day is shown. On a small or low day nothing is asked for and nothing is drawn.
 */
export default function TodayCard({ small }: { small: boolean }) {
  const { uid, day, mock, rows } = useFlow();
  const low = rows.day_plans.find((plan) => plan.localDate === day)?.energy === "low";
  if (!partOn() || mock || small || low) return null;
  return <Chosen key={uid} />;
}

function Chosen() {
  const { uid, day, go } = useFlow();
  const [id, choose] = useState(() => todayGoal(uid));
  const [board, setBoard] = useState<Board>();
  const [off, turnOff] = useState(hidden);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new day reads the goal again
  useEffect(() => {
    const hide = () => turnOff(true);
    window.addEventListener("tempo:quiet-page", hide);
    let live = true;
    const read = () => {
      if (id && !hidden() && document.visibilityState === "visible")
        ask(uid, "open", { board: id }).then(
          (answer) => live && setBoard(answer.board),
          // Today never waits for a goal and never complains about one.
          () => live && setBoard(undefined)
        );
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => {
      live = false;
      window.removeEventListener("tempo:quiet-page", hide);
      document.removeEventListener("visibilitychange", read);
    };
  }, [id, uid, day]);
  if (off || !id || !board || board.private || board.kind === "area") return null;
  const next = board.next?.medicine ? null : board.next;
  return (
    <Card asChild className="goalboard goal-today gap-3 px-4 py-3.5">
      <section aria-label="Your goal">
        <Button className="text goal-open" onClick={() => go("goal", board.id)}>
          <span>
            <strong dir="auto">{board.title}</strong>
            <small>{progressWords(board.progress)}</small>
          </span>
        </Button>
        {next && (
          <p>
            Next step: <bdi>{next.title}</bdi>
          </p>
        )}
        <div className="goal-row">
          {next && <StartStep item={next} hidden={false} />}
          <Button
            className="link"
            onClick={() => {
              chooseToday(uid, null);
              choose(null);
            }}
          >
            Hide
          </Button>
        </div>
      </section>
    </Card>
  );
}
