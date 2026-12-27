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

createRoot(document.body).render(<Fixture />);
