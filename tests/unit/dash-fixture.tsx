/** @jsxRuntime classic */
/** @jsx React.createElement */
import React from "../../apps/web/node_modules/react";
import { createRoot } from "../../apps/web/node_modules/react-dom/client";
import { Dashboard } from "../../apps/web/components/dash/Dashboard";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { reason } from "../../apps/web/lib/insforge/flow/contract";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";

const root = createRoot(document.querySelector("fieldset")!);
function show(uid: string, status = "approved", busyDay = false) {
  const cal = calendar("Pacific/Kiritimati"),
    day = cal.date();
  const account = { user: { id: uid }, access: { status } };
  const rows = {
    day_plans: [],
    tasks: busyDay
      ? ["Plan", "Read", "Write", "Started"].map((title, i) => ({
          _id: String(i),
          title,
          createdAt: i,
          doOn: day,
          status: i === 3 ? "in_progress" : "todo",
          priority: "medium",
        }))
      : [
          {
            _id: "a",
            createdAt: 1,
            title: uid + " draft",
            dueAt: cal.at(day, "01:00"),
            status: "todo",
            energy: "low",
            priority: "high",
          },
        ],
    flow_items: [{ kind: "card", title: uid + " question" }],
    habits: [{ name: "Walk" }],
    habit_check_ins: [],
    time_blocks: [],
    notes: [{ title: "Field notes", pageType: "project" }],
  };
  const view = {
    uid,
    account,
    cal,
    day,
    rows,
    go: () => {},
    run: async (write: () => Promise<unknown>) => {
      try {
        await write();
      } catch (error) {
        root.render(<p data-workspace-refusal={reason(error)}>Sign in again</p>);
      }
    },
    client: { account: async () => account },
  };
  root.render(
    <Context.Provider value={view as unknown as View}>
      <Dashboard />
    </Context.Provider>
  );
}
Object.assign(window, { show });
show("River");
