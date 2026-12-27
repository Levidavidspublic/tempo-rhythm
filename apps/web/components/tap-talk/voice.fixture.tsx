import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../flow/ui";
import { VoiceScreen, type VoiceSlots } from "./VoiceScreen";
import { createTalk } from "./talk";

// Temporary drawing controls live only in this test fixture.
const slots: VoiceSlots = {
  FocusView: ({ children, onClose }) => <section data-fixture-shell="" className="voice-view" aria-label="Voice coach">
    <header>
      <Button aria-label="Close" onClick={onClose}>
        <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6L18 18M6 18L18 6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.75"/>
        </svg>
      </Button>
      <strong>Coach</strong>
      <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="8" fill="white"/>
        <path fill="var(--blue)" d="M6 27Q5 25 7 25L12 6.5H20L25 25Q27 25 26 27Z"/>
        <path className="voice-t" d="M11 9.5H21V13H17.6V22A1.7 1.7 0 1 1 14.4 22V13H11Z" fill="white"/>
      </svg>
    </header>
    {children}
  </section>,
  Action: ({ label, kind, disabled, onClick }) => (
    <Button data-fixture-action={label} data-kind={kind} aria-label={label} disabled={disabled} onClick={onClick}
      className={kind === "main" || kind === "stop" ? "primary" : undefined}>
      {kind === "stop" ? <span/> : label}
    </Button>
  ),
};

let first = true;
const talk = createTalk({
  approved: () => true,
  capture: async (signal, listening) => {
    listening();
    if (first) return new Uint8Array([1, 0]);
    return new Promise((_, reject) => {
      signal.onabort = () => reject(Error());
    });
  },
  transcribe: async () => "I have three things and I can’t start any of them.",
  history: () => [],
  help() {},
  checkedReply: async (_, emit) => {
    if (document.title === "List") {
      for (const piece of "Plan:\n1. Wait 1.5 hours\n2. Start at 7.30") emit(piece, "fragment");
      return;
    }
    emit("Let’s make it one.");
    emit("Which one is bothering you most?");
  },
  player: { speak() {}, stop() {} },
});

async function mount() {
  await talk.tap();
  if (document.title === "Playback") {
    for (const event of ["playing", "idle", "unavailable"] as const) {
      window.addEventListener(event, () => talk.playback(event));
    }
    window.addEventListener("confirmed", () => talk.confirmedDone());
  } else {
    talk.choose("Skip");
    first = false;
    void talk.tap();
  }
  const root = createRoot(document.body);
  window.addEventListener("unmount", () => root.unmount());
  talk.subscribe(() => { document.body.dataset.phase = talk.getSnapshot().phase; });
  root.render(<StrictMode>
    <VoiceScreen slots={slots} talk={talk} onType={() => { document.title = "Typing"; }} />
  </StrictMode>);
}
void mount();
