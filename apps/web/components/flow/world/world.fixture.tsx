import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { TaskRow } from "../Tasks";
import { Context, type View } from "../ui";
import { completionRipple, Ripple, Strip, Waterfall, Wave } from "../World";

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


// Same keyed parents as Tasks. Only the save and subsequent reload are simulated.
function MovingTask() {
  const [done, setDone] = useState(false);
  const feedback = useRef<ReturnType<typeof completionRipple>>(undefined);
  const [fail, setFail] = useState(true);
  const task = { _id: "sample", title: "Sort cards", status: done ? "done" : "todo" } as View["rows"]["tasks"][number];
  const view: Pick<View, "screen" | "tick" | "run"> = {
    screen: "tasks",
    tick: async () => {
      if (fail) throw new Error("Save refused");
    },
    run: async (write) => {
      const after = feedback.current;
      feedback.current = undefined;
      try {
        await write();
      } catch {
        setFail(false);
        return;
      }
      after?.();
      setDone(!done);
    },
  };
  return (
    <Context.Provider value={view as View}>
      <output>{fail ? "First save will fail" : "Retry"}</output>
      {["Open", "Completed"].map((group) => (
        <section key={group} style={{ minHeight: 140 }}
          onChangeCapture={event => {
            if (event.target instanceof HTMLInputElement) feedback.current = completionRipple(event.target);
          }}
        >
          <h2>{group}</h2>
          {done === (group === "Completed") && (
            <TaskRow key={task._id} task={task} />
          )}
        </section>
      ))}
    </Context.Provider>
  );
}

createRoot(document.body).render(document.body.hasAttribute("data-move") ? <MovingTask /> : <Fixture />);
