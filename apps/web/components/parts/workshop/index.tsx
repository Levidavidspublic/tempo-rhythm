"use client";
import { useFlow } from "../../flow/ui";
import { collect } from "../../../lib/dashboards/data";
import { Studio } from "./Studio";

export default function Workshop() {
  const { rows, day, cal, mock, prefs } = useFlow();
  if (mock) return <p>Sign in to save your work.</p>;
  // Flow supplies only the route's declared reads. Keep unrelated sources empty.
  const data = collect(
    {
      tasks: rows.tasks,
      calendar_events: rows.calendar_events,
      goals: rows.goals,
      notes: [],
      focus_blocks: [],
      habits: [],
      habit_check_ins: [],
      flow_items: [],
      agents: [],
      approvals: [],
      artifacts: [],
    },
    day,
    cal,
    prefs.weekStartsOn
  );
  return <Studio data={data} />;
}
