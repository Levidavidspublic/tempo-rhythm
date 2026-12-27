import { createRoot } from "react-dom/client";
import { CalmControls } from "./CalmControls";
import { createCalmSound } from "./sound";

// Test-only stand-in for the shared action slot.
function Action({ playing, toggle }: { playing: boolean; toggle: () => void }) {
  return (
    <button type="button" onClick={toggle}>
      {playing ? "Stop" : "Play"}
    </button>
  );
}

const root = createRoot(document.body.appendChild(document.createElement("main")));
const contexts: AudioContext[] = [];
function owner() {
  const sound = createCalmSound(() => {
    const context = new AudioContext();
    contexts.push(context);
    return context;
  });
  root.render(<CalmControls sound={sound} Action={Action} />);
  return sound;
}
const first = owner();
Object.assign(window, {
  states: () => contexts.map((context) => context.state),
  switchOwner() {
    const hold = first.beforeSpeech();
    first.dispose();
    owner();
    hold.finish();
    first.play();
  },
});
