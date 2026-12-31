import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Rail } from "../../flow/Zen";
import { Tasks } from "../../flow/Tasks";
import { Context, type View } from "../../flow/ui";
import { Drafts, openDrafts } from "../../flow/Pages";
import { calendar } from "../../../lib/insforge/flow/dates";
import { withRepeats } from "../../../lib/parts/repeat/tasks";
import { operations, type Undo } from "../../../lib/insforge/flow/operations";
import { practice } from "../../../lib/insforge/flow/practice";
import type { Tables } from "../../../lib/insforge/flow/contract";
import "../../flow/flow.css";

const uid = "00000000-0000-4000-8000-000000000001";
const cal = calendar("Asia/Jerusalem");
const drafts = openDrafts(uid);
const client = withRepeats({
  ...practice().client,
  async list() {
    return (await fetch("/tasks")).json();
  },
  async update(_uid: string, _key: string, id: string, patch: unknown) {
    await fetch("/tasks", { method: "POST", body: JSON.stringify({ id, patch }) });
    return id;
  },
});
function Screen() {
  const [tasks, set] = useState<Tables["tasks"]>([]);
  const [undo, remember] = useState<Undo>();
  const reload = async () => set(await client.list(uid, "tasks"));
  const view = {
    uid,
    cal,
    day: cal.date(),
    screen: "tasks",
    id: "",
    rows: { tasks, notes: [] },
    ...operations(client, uid, remember),
    client,
    run: async (write: () => Promise<unknown>, after?: () => void) => {
      await write();
      await reload();
      after?.();
    },
    reload,
    mock: false,
    device: {},
    prefs: {},
  } as unknown as View;
  return (
    <div className="tf" data-tempo-flow="" data-screen="tasks" dir={document.dir}>
      <Rail screen="tasks" go={() => {}} />
      <div className="workspace-panes">
        <main>
          <header className="topbar">
            <h1>Tasks</h1>
          </header>
          <div className="content" id="flow-content">
            <Context.Provider value={view}>
              <Drafts.Provider value={drafts}>
                <fieldset>
                  <Tasks />
                  {undo && (
                    <button
                      type="button"
                      onClick={async () => {
                        await undo.restore();
                        remember(undefined);
                        await reload();
                      }}
                    >
                      Undo tick
                    </button>
                  )}
                </fieldset>
              </Drafts.Provider>
            </Context.Provider>
          </div>
        </main>
      </div>
    </div>
  );
}
createRoot(document.body).render(<Screen />);
