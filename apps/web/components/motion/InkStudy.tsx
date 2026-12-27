import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../flow/ui";
import { InkFriend } from "./InkFriend";

const query = new URLSearchParams(location.search);
const still = query.has("still");
const root = createRoot(document.getElementById("root")!);

function Study({ art }: { art: boolean }) {
  return (
    <div
      className="tf auth"
      data-tempo-flow=""
      data-zen-theme={query.has("night") ? "dark" : "light"}
      data-still={still}
      style={
        {
          "--font-newsreader": "Newsreader",
          display: "grid",
          gridTemplateColumns: "1fr",
          placeItems: "center",
          padding: "5vw",
        } as React.CSSProperties
      }
    >
      <main className="paper stack" style={{ width: "min(100%, 38rem)" }}>
        <h1 style={{ fontFamily: "var(--tp-font-serif)" }}>Ink on paper</h1>
        <p>Tap a friend or press Enter or Space to say hello.</p>
        <div className="flex flex-wrap justify-around gap-6">
          {(["wren", "snail"] as const).map((kind) =>
            art ? (
              <InkFriend key={kind} kind={kind} reducedMotion={still} />
            ) : (
              <div key={kind} className="grid justify-items-center gap-2">
                <Button>Greet the {kind}</Button>
                <span>The {kind} is resting.</span>
              </div>
            )
          )}
        </div>
      </main>
    </div>
  );
}

declare global {
  interface Window {
    measureInk(): { baseline: number; art: number; delta: number };
  }
}

// Remount each time. Include synchronous layout, exclude the shared bundle and network.
let run = 0;
function mount(art: boolean) {
  const start = performance.now();
  flushSync(() => root.render(<Study key={++run} art={art} />));
  document.body.getBoundingClientRect();
  return performance.now() - start;
}
window.measureInk = () => {
  const plain = [];
  const drawn = [];
  for (let i = 0; i < 21; i++) {
    plain.push(mount(false));
    drawn.push(mount(true));
  }
  const median = (times: number[]) => times.sort((a, b) => a - b)[10];
  const baseline = median(plain);
  const art = median(drawn);
  return { baseline, art, delta: art - baseline };
};
mount(!query.has("baseline"));
