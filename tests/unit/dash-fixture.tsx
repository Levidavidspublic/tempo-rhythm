/** @jsxRuntime classic */
/** @jsx React.createElement */
import React from "../../apps/web/node_modules/react";
import { createRoot } from "../../apps/web/node_modules/react-dom/client";
import { Dashboard } from "../../apps/web/components/dash/Dashboard";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";

const root = createRoot(document.querySelector("fieldset")!);
function show(uid: string, status = "approved") {
  const cal = calendar("UTC"),
    day = cal.date();
  const account = { user: { id: uid }, access: { status } };
  const rows = {
    tasks: [{ title: uid + " draft", doOn: day, status: "todo", energy: "low", priority: "high" }],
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
