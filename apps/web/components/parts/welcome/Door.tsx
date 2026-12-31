import styles from "./welcome.module.css";
import { lazy, Suspense, useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { HelpFirst } from "../../flow/JobTeam";
import { usePlannerText } from "../../flow/Pages";
import { Button, useFlow } from "../../flow/ui";
import { addTask, liveStore, readTask } from "@/lib/projects/store";
import { settleQuickAdd } from "@/lib/projects/send";
import { isPractice } from "@/lib/insforge/flow/practice";
import { fail, uuid } from "@/lib/insforge/flow/contract";

// Keep the planner and crisis helpers in their existing workspace chunks.
const Welcome = process.env.NEXT_PUBLIC_TEMPO_PART_WELCOME === "1"
  ? lazy(() => import("./Welcome")) : null;

function sharedFlow() {
  return { useFlow, usePlannerText, Help, HelpFirst, useHelpGate, Button,
    addTask, liveStore, readTask, settleQuickAdd, isPractice, fail, uuid };
}

export type SharedFlow = ReturnType<typeof sharedFlow>;

export function WelcomeDoor({ today, busy }: { today: boolean; busy: boolean }) {
  const [asked, ask] = useState(() => today && new URLSearchParams(location.search).get("tour") === "1");
  if (!Welcome) return null;
  return (
    <div className={styles.entry}>
      {!today && !asked ? (
        <Button className="link welcome-link" style={{ fontSize: "1.125rem" }} onClick={() => ask(true)}>
          What can I do here?
        </Button>
      ) : (
        <Suspense fallback={null}>
          <Welcome busy={busy} requested={asked} flow={sharedFlow()} />
        </Suspense>
      )}
    </div>
  );
}
