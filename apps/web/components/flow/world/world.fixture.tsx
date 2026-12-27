import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Ripple, Strip, Waterfall, Wave } from "../World";

function Fixture() {
  const [done, setDone] = useState(true);
  const [count, renderAgain] = useState(0);
  return (
    <main>
      <section className="tp-world-sheet">
        <button type="button" aria-pressed={done} onClick={() => setDone(!done)}
          style={{ position: "relative", width: 48, height: 48 }}>
          Tick
          <Ripple done={done} className="ring" />
        </button>
        <button type="button" onClick={() => renderAgain(count + 1)}>Render {count}</button>
      </section>
      <Strip />
      <Wave />
      <Waterfall />
    </main>
  );
}

import { TaskRow } from "../Tasks";
import { Context, type View } from "../ui";

// Same keyed parents as Tasks. Only the save and subsequent reload are simulated.
function MovingTask() {
  const [done, setDone] = useState(false);
  const [fail, setFail] = useState(true);
  const task = { _id: "sample", title: "Sort cards", status: done ? "done" : "todo" } as View["rows"]["tasks"][number];
  const view = {
    screen: "tasks",
    tick: async () => {
      if (fail) throw new Error("Save refused");
    },
    run: async (write, after) => {
      try {
        await write();
      } catch {
        setFail(false);
        return;
      }
      after?.();
      setDone(!done);
    },
  } as View;
  return (
    <Context.Provider value={view}>
      <output>{fail ? "First save will fail" : "Retry"}</output>
      {["Open", "Completed"].map((group) => (
        <section key={group} style={{ minHeight: 140 }}>
          <h2>{group}</h2>
          {done === (group === "Completed") && (
            <div key={task._id}>
              <TaskRow task={task} />
              <Ripple done={done} />
            </div>
          )}
        </section>
      ))}
    </Context.Provider>
  );
}

createRoot(document.body).render(document.body.hasAttribute("data-move") ? <MovingTask /> : <Fixture />);
