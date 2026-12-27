import { createRoot } from "react-dom/client";
import { VoiceScreen } from "./VoiceScreen";
import { createTalk } from "./talk";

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
  createRoot(document.body).render(
    <VoiceScreen talk={talk} onType={() => { document.title = "Typing"; }} />
  );
}
void mount();
