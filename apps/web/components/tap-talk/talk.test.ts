import { expect, test } from "bun:test";
import { conversationRoute } from "../../lib/ai/crisis";
import { createTalk, type Ports } from "./talk";

function setup(text = "Help me start") {
  const spoken: string[] = [];
  const pcm = new Uint8Array([2, 1]);
  const calls: string[] = [];
  const ports: Ports = {
    approved: () => true,
    capture: async () => { calls.push("mic"); return pcm; },
    transcribe: async () => text,
    history: () => [],
    help: () => { calls.push("help"); },
    checkedReply: async (words, emit) => {
      calls.push(words);
      emit("First.");
      expect(spoken).toEqual(["First."]);
      emit("Second?");
    },
    player: { speak: s => spoken.push(s), stop: () => { spoken.length = 0; } },
  };
  return { talk: createTalk(ports), ports, calls, spoken, pcm };
}

test("only deliberate approved tap asks permission, denial keeps typing", async () => {
  const { ports, calls, talk } = setup();
  expect(calls).toEqual([]);
  ports.approved = () => false;
  await talk.tap();
  expect(calls).toEqual([]);
  ports.approved = () => true;
  ports.capture = async () => { throw Error(); };
  await talk.tap();
  expect(talk.getSnapshot().phase).toBe("type");
});

test("show words, speak checked sentences immediately, ask once across modes and clear", async () => {
  const { talk, calls, spoken, pcm } = setup();
  await talk.tap();
  expect(calls).toEqual(["mic", "Help me start"]);
  expect(talk.getSnapshot().transcript).toBe("Help me start");
  expect(spoken).toEqual(["First.", "Second?"]);
  expect(pcm.some(Boolean)).toBe(false);
  expect(talk.getSnapshot().question).toBe(true);
  talk.choose("Voice");
  talk.firstUse();
  expect(talk.getSnapshot().question).toBe(false);
  expect(talk.getSnapshot().preference).toBe("Voice");
  talk.dispose();
  expect(spoken).toEqual([]);
  expect(talk.getSnapshot().transcript).toBe("");
  expect(talk.getSnapshot().preference).toBeUndefined();
  await talk.tap();
  expect(calls).toHaveLength(2);
});

test("stop during reply aborts, drains player and ignores late sentences", async () => {
  const { ports, spoken, talk } = setup();
  let stopped = false;
  ports.checkedReply = async (_, emit, signal) => {
    signal.onabort = () => { stopped = true; };
    emit("One.");
    talk.stop();
    expect(stopped).toBe(true);
    expect(spoken).toEqual([]);
    emit("Late.");
  };
  await talk.tap();
  expect(stopped).toBe(true);
  expect(spoken).toEqual([]);
  expect(talk.getSnapshot().question).toBe(false);
});

test("overlap aborts the old recording and clears returned audio", async () => {
  const { ports, talk, calls } = setup();
  const late = new Uint8Array([8, 9]);
  let release!: () => void;
  ports.capture = signal => new Promise(resolve => {
    release = () => { expect(signal.aborted).toBe(true); resolve(late); };
  });
  const first = talk.tap();
  ports.capture = async () => new Uint8Array([1, 1]);
  await talk.tap();
  release();
  await first;
  expect(late.some(Boolean)).toBe(false);
  expect(calls).toEqual(["Help me start"]);
});

test("typed crisis panel and medicine decision precede model output", async () => {
  const urgent = setup("I want to kill myself");
  await urgent.talk.tap();
  expect(urgent.calls).toEqual(["mic", "help"]);
  expect(urgent.spoken).toEqual([]);
  const text = "Should I take more Ritalin?";
  const medicine = setup(text);
  await medicine.talk.tap();
  expect(medicine.calls).toEqual(["mic"]);
  expect(medicine.talk.getSnapshot().reply).toBe(conversationRoute(text, []).own!);
  expect(medicine.spoken.join(" ")).toBeTruthy();
});

test("mood follows permission, mic, processing and real player signals only", async () => {
  const { ports, talk } = setup();
  const moods: string[] = [];
  talk.subscribe(() => moods.push(talk.getSnapshot().mood));
  ports.capture = async (_, ready) => { ready(); return new Uint8Array([0,1]); };
  await talk.tap();
  expect(moods).toContain("listening");
  expect(moods).toContain("thinking");
  expect(moods).not.toContain("happy");
  expect(moods).not.toContain("talking");
  talk.playback("playing");
  expect(talk.getSnapshot().mood).toBe("talking");
  talk.playback("idle");
  expect(talk.getSnapshot().mood).toBe("idle");
  talk.confirmedDone();
  expect(talk.getSnapshot().mood).toBe("happy");
  talk.stop();
  talk.playback("playing");
  expect(talk.getSnapshot().mood).toBe("resting");
  await talk.tap();
  talk.playback("unavailable");
  expect(talk.getSnapshot().mood).toBe("resting");
  expect(talk.getSnapshot().reply).toBeTruthy();
});

test("revoking approval while transcribing clears prior owner state and never speaks", async () => {
  const { ports, talk, spoken } = setup();
  await talk.tap();
  talk.choose("Voice");
  ports.transcribe = async () => {
    ports.approved = () => false;
    return "Not current";
  };
  await talk.tap();
  expect(talk.getSnapshot().transcript).toBe("");
  expect(talk.getSnapshot().reply).toBe("");
  expect(talk.getSnapshot().preference).toBeUndefined();
  expect(spoken).toEqual([]);
});

test("incomplete checked chunks never go to playback", async () => {
  const { ports, talk, spoken } = setup();
  ports.checkedReply = async (_, emit) => {
    emit("Not finished");
    emit(" yet. Next");
    emit(" one!");
  };
  await talk.tap();
  expect(spoken).toEqual(["Not finished yet.", "Next one!"]);
});

for (const single of [true, false]) {
  test("checked heading, list and final line keep boundaries, single emit " + single, async () => {
    const { ports, talk, spoken } = setup();
    const lines = ["Here is a small plan:", "- Open the laptop", "- Write one line", "Then take a break. You can stop there."];
    ports.checkedReply = async (_, emit) => {
      for (const line of single ? [lines.join("\n")] : lines) emit(line);
      emit("Start with one thing");
    };
    await talk.tap();
    const expected = [lines[0], "Open the laptop", "Write one line", "Then take a break.", "You can stop there.", "Start with one thing"];
    expect(spoken).toEqual(expected);
    expect(talk.getSnapshot().reply).toEqual(expected.join(" "));
  });
}

test("explicit units play immediately, fragments flush only on successful completion", async () => {
  const { ports, talk, spoken } = setup();
  const snapshots: string[][] = [];
  ports.checkedReply = async (_, emit) => {
    emit("Begin here", "unit");
    snapshots.push([...spoken]);
    emit("Try so", "fragment");
    emit("mething", "fragment");
    snapshots.push([...spoken]);
  };
  await talk.tap();
  expect(snapshots).toEqual([["Begin here"], ["Begin here"]]);
  expect(spoken).toEqual(["Begin here", "Try something"]);
});

test("finished playback returns directly to Talk and logs real turn events", async () => {
  const { talk, ports } = setup();
  const before = performance.now();
  const stamps: [string, number][] = [];
  ports.onTiming = (name, time) => stamps.push([name, time]);
  await talk.tap();
  talk.playback("playing");
  talk.playback("idle");
  expect(talk.getSnapshot().phase).toBe("idle");
  expect(stamps.map(([name]) => name)).toEqual(["captureEnd","modelStart","firstSentence","playing"]);
  expect(stamps.every(([, time], i) => time >= (i ? stamps[i-1][1] : before) && time <= performance.now())).toBe(true);
});

test("every cut and chunk width matches whole checked speech and display", async () => {
  const lines = [
    "Plan:", "1. It takes 1.5 hours. Leave at 7.30 today.",
    "2. Ask Dr. Lee, e.g. at 5 p.m. today. Then go!",
    "3) Wait... Really?! Yes.", "- Last unfinished phrase",
  ];
  const text = lines.join("\r\n");
  async function collect(parts: string[], mode: "unit" | "fragment") {
    const { talk, ports, spoken } = setup();
    ports.checkedReply = async (_, emit) => {
      for (const part of parts) emit(part, mode);
    };
    await talk.tap();
    const { reply, display } = talk.getSnapshot();
    return { spoken, reply, display };
  }
  const whole = await collect([text], "unit");
  expect(whole.spoken).toEqual(["Plan:", "It takes 1.5 hours.", "Leave at 7.30 today.",
    "Ask Dr. Lee, e.g. at 5 p.m. today.", "Then go!", "Wait...", "Really?!", "Yes.", "Last unfinished phrase"]);
  for (let cut = 0; cut <= text.length; cut++) {
    expect(await collect([text.slice(0, cut), text.slice(cut)], "fragment")).toEqual(whole);
  }
  for (let width = 1; width <= text.length; width++) {
    const parts = [];
    for (let i = 0; i < text.length; i += width) parts.push(text.slice(i, i + width));
    expect(await collect(parts, "fragment")).toEqual(whole);
  }
  expect(whole.display).toBe("Plan:\nIt takes 1.5 hours. Leave at 7.30 today.\nAsk Dr. Lee, e.g. at 5 p.m. today. Then go!\nWait... Really?! Yes.\nLast unfinished phrase");
  expect(await collect(lines, "unit")).toEqual(whole);
});

test("fragment lookahead releases a stable sentence but drops a failed tail", async () => {
  const { talk, ports } = setup();
  const heard: string[] = [];
  ports.player.speak = text => heard.push(text);
  const seen: string[][] = [];
  ports.checkedReply = async (_, emit) => {
    emit("Wait until 5 p.m. ", "fragment");
    seen.push([...heard]);
    emit("today. Try", "fragment");
    seen.push([...heard]);
    throw Error();
  };
  await talk.tap();
  expect(seen).toEqual([[], ["Wait until 5 p.m. today."]]);
  expect(heard).toEqual(["Wait until 5 p.m. today."]);
});

test("queue start keeps thinking until output and never stamps playback", async () => {
  const { talk, ports } = setup();
  const events: string[] = [];
  ports.onTiming = name => events.push(name);
  await talk.tap();
  expect(talk.getSnapshot().mood).toBe("thinking");
  talk.playback("queued");
  expect(talk.getSnapshot().mood).toBe("thinking");
  expect(events).not.toContain("playing");
  talk.playback("playing");
  expect(talk.getSnapshot().mood).toBe("talking");
  expect(events.at(-1)).toBe("playing");
});
