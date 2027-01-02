import { createRoot } from "../../apps/web/node_modules/react-dom/client";
import { createElement as el } from "../../apps/web/node_modules/react";
import { Workspace } from "../../apps/web/components/flow/App";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { ThemeProvider } from "../../apps/web/components/providers/ThemeProvider";
import { practice } from "../../apps/web/lib/insforge/flow/practice";

// Use the real Flow workspace in its signed-in branch, with synthetic planner rows.
const { client, account, signOut } = practice();
const root = createRoot(document.body);
async function open(path: string, task: string, connected: boolean) {
  const uid = account.user.id;
  account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
  client.connectionStatus = async () => (connected ? "connected" : "disconnected");
  if (!(await client.list(uid, "tasks")).length)
    await client.addPlan(uid, [{ id: task, title: "One", dueAt: Date.now() }]);
  root.render(
    el(
      LocaleProvider,
      null,
      el(
        ThemeProvider,
        null,
        el(Workspace, {
          key: path,
          session: { status: "approved", client, account },
          mock: false,
          path,
          exit: signOut,
          invalidate: signOut,
        })
      )
    )
  );
}
Object.assign(window, { openFixture: open });
