import { expect, test } from "bun:test";
import { createTranscriber, type Dependencies } from "./index";

function fixture() {
  const events: string[] = [];
  let remaining = 1000;
  const deps: Dependencies = {
    session: () => ({ owner: "one", ai: true, microphone: true, external: false }),
    local: { licensed: true, measured: true, decode: async () => {
      events.push("local");
      return " Hello ";
    } },
    reserve: async (owner, ms, engine) => {
      events.push(owner, String(ms), engine);
      if (remaining < ms) return null;
      remaining -= ms;
      return async spent => { events.push(spent ? "charged" : "released"); };
    },
  };
  return { deps, events, run: createTranscriber(deps) };
}
const audio = (ms = 1000) => new Uint8Array(ms * 32).fill(2);
const signal = new AbortController().signal;

test("trusted owner, duration from PCM, exhausted person and oversized turn", async () => {
  const { events, run } = fixture();
  for (const data of [audio(30001), audio(0), new Uint8Array([9])]) {
    expect(await run(data, signal)).toBeNull();
    expect(data.some(Boolean)).toBe(false);
  }
  expect(events).toHaveLength(0);
  const bytes = audio();
  expect(await run(bytes, signal)).toBe("Hello");
  expect(bytes.some(Boolean)).toBe(false);
  expect(events).toEqual(["one", "1000", "parakeet", "local", "charged"]);
  expect(await run(audio(), signal)).toBeNull();
  expect(events.filter(x => x === "local")).toHaveLength(1);
});

test("no session, AI or mic approval, measurement or licence means no call", async () => {
  const { deps, run, events } = fixture();
  const session = deps.session;
  for (const patch of [{ ai: false }, { microphone: false }, { owner: "" }, null]) {
    deps.session = () => patch && { ...session()!, ...patch };
    expect(await run(audio(), signal)).toBeNull();
  }
  deps.session = session;
  deps.local!.licensed = false;
  expect(await run(audio(), signal)).toBeNull();
  deps.local!.licensed = true;
  deps.local!.measured = false;
  expect(await run(audio(), signal)).toBeNull();
  expect(events).toEqual([]);
});

test("Whisper only by explicit current opt-in and verified terms, never retry audio", async () => {
  const { deps, run, events } = fixture();
  deps.whisper = { verified: false, decode: async () => "remote" };
  deps.local!.decode = async () => { throw Error(); };
  expect(await run(audio(1), signal)).toBeNull();
  deps.local = undefined;
  expect(await run(audio(1), signal)).toBeNull();
  deps.session = () => ({ owner: "two", ai: true, microphone: true, external: true });
  expect(await run(audio(1), signal)).toBeNull();
  deps.whisper.verified = true;
  expect(await run(audio(1), signal)).toBe("remote");
  expect(events).toEqual(["one","1","parakeet","charged","two","1","whisper","charged"]);
});

test("cancel during hold releases once, same owner cannot overlap", async () => {
  const { run, events } = fixture();
  const controller = new AbortController();
  const first = run(audio(), controller.signal);
  const next = run(audio(), signal);
  controller.abort();
  expect(await first).toBeNull();
  expect(await next).toBeNull();
  expect(events).toEqual(["one", "1000", "parakeet", "released"]);
});
