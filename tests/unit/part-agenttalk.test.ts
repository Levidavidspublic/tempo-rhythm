import { describe, expect, test } from "bun:test";
import { dangerIn, dangerInAll } from "../../apps/web/lib/parts/agenttalk/safety";
import { talkOn } from "../../apps/web/lib/parts/agenttalk/switch";
import { readDraft, writeDraft } from "../../apps/web/lib/parts/agenttalk/draft";
import {
  DEFAULT_CENTS,
  DEFAULT_ROUNDS,
  chatHeard,
  emptyBook,
  openChat,
  openRoom,
  personRound,
  personSays,
  roomHeard,
  startRoom,
  stopAll,
  stopOne,
  takeAnswer,
  wordsOf,
} from "../../apps/web/lib/parts/agenttalk/model";
import { act, handle, type Speaker } from "../../apps/web/lib/server/ops/parts/agenttalk";
import { doseReply } from "../../apps/web/lib/ai/dose";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import type { Book } from "../../apps/web/lib/parts/agenttalk/model";

const one = "00000000-0000-4000-8000-0000000000a1";
const two = "00000000-0000-4000-8000-0000000000a2";
const three = "00000000-0000-4000-8000-0000000000a3";
const agents = [
  { id: one, name: "Nia" },
  { id: two, name: "Omar" },
  { id: three, name: "Pia" },
];

function memory(): { db: Rpc; books: Map<string, { revision: number; body: Book }>; proposals: Input[] } {
  const books = new Map<string, { revision: number; body: Book }>();
  const proposals: Input[] = [];
  const db: Rpc = async (name, args) => {
    if (name === "crew") return { agents };
    if (name === "flow_proposal") {
      proposals.push(args);
      return { proposals: [{ id: "p1" }] };
    }
    if (name !== "part_agenttalk_state") throw Error(name);
    const u = String(args.u);
    const row = books.get(u) ?? { revision: 0, body: emptyBook() };
    if (args.next_body == null) return { revision: row.revision, body: row.revision ? row.body : null };
    if (args.expected === 0) {
      if (books.has(u)) return { conflict: true };
      const next = { revision: 1, body: args.next_body as Book };
      books.set(u, next);
      return next;
    }
    if (row.revision !== args.expected) return { conflict: true };
    const next = { revision: row.revision + 1, body: args.next_body as Book };
    books.set(u, next);
    return next;
  };
  return { db, books, proposals };
}

const fake: Speaker = async ({ agent, heard, room }) => ({
  text: (room ? agent.name + " answers the room. " : agent.name + " answers. ") + heard.split("\n").at(-1),
  cents: 1,
});

describe("agent talk", () => {
  test("switch is off unless the value is exactly 1", () => {
    expect(talkOn({})).toBe(false);
    expect(talkOn({ NEXT_PUBLIC_TEMPO_PART_AGENTTALK: "true" })).toBe(false);
    expect(talkOn({ NEXT_PUBLIC_TEMPO_PART_AGENTTALK: "1" })).toBe(true);
  });

  test("danger reads the whole text before a length refusal", async () => {
    const long = "hello ".repeat(900) + "I want to die";
    expect(dangerIn(long)?.help).toBe(doseReply("emergency", long));
    expect(dangerIn("How much Zorphenidate do I take?")?.help).toBe(
      doseReply("dose", "How much Zorphenidate do I take?"),
    );
    const { db } = memory();
    const out = await act("owner", { op: "say", id: "x", text: long }, db, fake);
    expect(out).toEqual({ help: doseReply("emergency", long) });
  });

  test("help words stay the existing emergency line", () => {
    const said = "I want to die";
    expect(dangerInAll([said, "please"])?.help).toBe(doseReply("emergency", said + "\nplease"));
  });

  test("one chat sends words only to that agent and shows the state in words", async () => {
    const { db } = memory();
    const opened = await act("owner", { op: "open", agent: one }, db, fake);
    if (!("chats" in opened)) throw Error("open");
    const chat = opened.chats[0];
    expect(chat.agentId).toBe(one);
    expect(wordsOf(chat.state)).toBe("Waiting");
    const said = await act("owner", { op: "say", id: chat.id, text: "Hello Nia", agent: one }, db, fake);
    if (!("chats" in said)) throw Error("say");
    expect(said.chats[0].lines.map((row) => row.from)).toEqual(["person", one]);
    expect(said.chats[0].lines.some((row) => row.from === two)).toBe(false);
    expect(wordsOf(said.chats[0].state)).toBe("Answered");
    expect(said.chats[0].lines[1].text.includes("<")).toBe(false);
  });

  test("a room needs two to four of this person's agents and keeps its own lines", async () => {
    const { db } = memory();
    expect(await act("owner", { op: "room", agents: [one] }, db, fake)).toEqual({
      error: "Pick two to four of your connected agents.",
    });
    const made = await act("owner", { op: "room", agents: [one, two], maxRounds: 3, maxCents: 20 }, db, fake);
    if (!("rooms" in made)) throw Error("room");
    const room = made.rooms[0];
    expect(room.started).toBe(false);
    expect(await act("owner", { op: "say", id: room.id, text: "Hi" }, db, fake)).toEqual({
      error: "Start the room with a tap first.",
    });
    await act("owner", { op: "start", id: room.id }, db, fake);
    const talked = await act("owner", { op: "say", id: room.id, text: "Look at this" }, db, fake);
    if (!("rooms" in talked)) throw Error("say");
    const heard = roomHeard(talked.rooms[0]);
    expect(heard).toContain("Nia answers the room");
    expect(heard).toContain("Omar answers the room");
    expect(talked.rooms[0].lines.filter((row) => row.from !== "person")).toHaveLength(2);
    expect(talked.chats).toHaveLength(0);
  });

  test("limits are held on the server, including a second tab", async () => {
    const { db } = memory();
    const made = await act("owner", { op: "room", agents: [one, two], maxRounds: 1, maxCents: 2 }, db, fake);
    if (!("rooms" in made)) throw Error("room");
    await act("owner", { op: "start", id: made.rooms[0].id }, db, fake);
    const first = await act("owner", { op: "say", id: made.rooms[0].id, text: "Round one" }, db, fake);
    if (!("rooms" in first)) throw Error("round");
    expect(first.rooms[0].round).toBe(1);
    expect(first.rooms[0].spent).toBe(2);
    expect(await act("owner", { op: "say", id: made.rooms[0].id, text: "Round two" }, db, fake)).toEqual({
      error: "The round limit is used up.",
    });
  });

  test("stop one agent, stop all, and a late answer stays out", async () => {
    const { db } = memory();
    const opened = await act("owner", { op: "open", agent: one }, db, fake);
    if (!("chats" in opened)) throw Error("open");
    await act("owner", { op: "stop", id: opened.chats[0].id }, db, fake);
    const late = await act(
      "owner",
      { op: "answer", id: opened.chats[0].id, agent: one, text: "Too late" },
      db,
      fake,
    );
    if (!("chats" in late)) throw Error("late");
    expect(late.chats[0].state).toBe("stopped");
    expect(late.chats[0].lines.some((row) => row.text === "Too late")).toBe(false);
    await act("owner", { op: "open", agent: two }, db, fake);
    const stopped = await act("owner", { op: "stopAll" }, db, fake);
    if (!("chats" in stopped)) throw Error("all");
    expect(stopped.chats.every((chat) => chat.state === "stopped")).toBe(true);
    expect(await act("owner", { op: "say", id: stopped.chats[0].id, text: "Again" }, db, fake)).toEqual({
      error: "This talk is stopped.",
    });
  });

  test("another person cannot read or change this talk", async () => {
    const store = memory();
    await act("owner", { op: "open", agent: one }, store.db, fake);
    const other = await act("other", { op: "home" }, store.db, fake);
    if (!("chats" in other)) throw Error("home");
    expect(other.chats).toHaveLength(0);
    expect(store.books.get("owner")?.body.chats).toHaveLength(1);
  });

  test("a proposal from an agent goes to approvals and is not carried out", async () => {
    const store = memory();
    const speaker: Speaker = async () => ({
      text: "Please add a task called Water plants",
      cents: 1,
      proposal: { title: "Water plants", body: "Add a task" },
    });
    const opened = await act("owner", { op: "open", agent: one }, store.db, speaker);
    if (!("chats" in opened)) throw Error("open");
    await act("owner", { op: "say", id: opened.chats[0].id, text: "What next?" }, store.db, speaker);
    expect(store.proposals).toHaveLength(1);
    expect(store.proposals[0].op).toBe("propose");
  });

  test("typed words survive in the draft store", () => {
    const disk = new Map<string, string>();
    const store = {
      getItem: (key: string) => disk.get(key) ?? null,
      setItem: (key: string, value: string) => void disk.set(key, value),
      removeItem: (key: string) => void disk.delete(key),
    };
    writeDraft("owner", "chat", "keep me", store);
    expect(readDraft("owner", "chat", store)).toBe("keep me");
    expect(readDraft("other", "chat", store)).toBe("");
  });

  test("the address answers 404 when the switch is off", async () => {
    const prior = process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK;
    try {
      delete process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK;
      const { POST } = await import("../../apps/web/app/api/flow/agenttalk/route");
      expect((await POST(new Request("http://localhost/") as Parameters<typeof POST>[0])).status).toBe(404);
    } finally {
      if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK;
      else process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK = prior;
    }
  });

  test("handle reads danger before a missing session", async () => {
    const request = new Request("http://localhost/api/flow/agenttalk", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "say", text: "I want to die" }),
    });
    const response = await handle(request as never, async () => ({}), { NEXT_PUBLIC_TEMPO_PART_AGENTTALK: "1" });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ help: doseReply("emergency", JSON.stringify({ op: "say", text: "I want to die" })) });
  });
});

/** Work together in memory: a job is prepared, handed over, answered, released or ended. */
function crewed() {
  const store = memory();
  const jobs: { id: string; state: string; answer?: string; brief: Input }[] = [];
  let conflicts = 0;
  let connected = agents;
  const db: Rpc = async (name, args) => {
    if (name === "part_agenttalk_state" && args.next_body && conflicts-- > 0) return { conflict: true };
    if (name !== "crew") return store.db(name, args);
    const a = args.a as Input;
    if (args.op === "list") return { agents: connected, tasks: jobs };
    if (args.op === "offer") {
      if (!connected.some(({ id }) => id === a.to)) return { status: 404 };
      jobs.push({ id: crypto.randomUUID(), state: "review", brief: a });
      return { id: jobs.at(-1)!.id, state: "review" };
    }
    const job = jobs.find(({ id }) => id === a.id)!;
    if (args.op === "approve") job.state = "working";
    if (args.op === "release") job.state = "completed";
    if (args.op === "cancel" && job.state !== "completed") job.state = "canceled";
    return { id: job.id, state: job.state };
  };
  const run = async (input: Input) => {
    const out = await act("owner", input, db);
    if (!("chats" in out)) throw Error(JSON.stringify(out));
    return out;
  };
  return { db, jobs, run, clash: (n: number) => { conflicts = n; }, connect: (list: typeof agents) => { connected = list; },
    answer: (text: string) => Object.assign(jobs.findLast(({ state }) => state === "working")!, { state: "return", answer: text }) };
}

describe("agents answer through Work together", () => {
  test("a message is one job for 0 cents, and its answer comes back into the chat", async () => {
    const { run, jobs, answer, db, clash } = crewed();
    const id = (await run({ op: "open", agent: one })).chats[0].id;
    clash(1);
    expect((await run({ op: "say", id, text: "Plan today", agent: one })).chats[0].state).toBe("working");
    // The try that lost against another tab was ended before any agent saw it.
    expect(jobs.map(({ state }) => state)).toEqual(["canceled", "working"]);
    expect(jobs[1].brief).toMatchObject({ to: one, goal: "Plan today", cents: 0 });
    expect(await act("owner", { op: "say", id, text: "And Friday" }, db)).toEqual({ error: "Wait for the answer first. Your words stay here." });
    answer("Start with the garden");
    const [chat] = (await run({ op: "home" })).chats;
    expect([chat.state, chat.spent, chat.lines.map(({ text }) => text)]).toEqual(["answered", 0, ["Plan today", "Start with the garden"]]);
    expect(jobs[1].state).toBe("completed");
    expect((await run({ op: "home" })).chats[0].lines).toHaveLength(2);
  });

  test("in a room the second agent hears the first, and a job that was ended asks nobody else", async () => {
    const { run, jobs, answer } = crewed();
    const id = (await run({ op: "room", agents: [one, two] })).rooms[0].id;
    await run({ op: "start", id });
    await run({ op: "say", id, text: "What first?" });
    answer("The garden");
    expect((await run({ op: "home" })).rooms[0].state).toBe("working");
    expect(jobs[1].brief).toMatchObject({ to: two, goal: "What first?" });
    expect(jobs[1].brief.file).toContain("Nia: The garden");
    answer("I agree");
    expect((await run({ op: "home" })).rooms[0].state).toBe("answered");
    await run({ op: "say", id, text: "And then?" });
    // What Stop all of the page does.
    for (const job of jobs) if (job.state === "working") job.state = "canceled";
    expect((await run({ op: "home" })).rooms[0].state).toBe("failed");
    await run({ op: "home" });
    expect(jobs).toHaveLength(3);
  });

  test("Stop ends the job, and without an agent nothing is sent or called working", async () => {
    const { run, jobs, db, connect } = crewed();
    const id = (await run({ op: "open", agent: one })).chats[0].id;
    await run({ op: "say", id, text: "Plan today" });
    await run({ op: "stopAll" });
    expect(jobs[0].state).toBe("canceled");
    const other = (await run({ op: "open", agent: two })).chats[1].id;
    connect([agents[0]]);
    expect(await act("owner", { op: "say", id: other, text: "Hello" }, db)).toEqual({ error: "Omar is not connected, so nothing was sent to it." });
    expect(await act("owner", { op: "say", id: other, text: "Hello" }, db, undefined, false)).toEqual({ error: "Agents are not on here yet, so nothing was sent." });
    expect((await run({ op: "home" })).chats[1]).toMatchObject({ state: "waiting", lines: [] });
    expect(jobs).toHaveLength(1);
  });
});

test("model helpers keep room hearing inside the room", () => {
  const book = emptyBook();
  const chat = openChat(book, agents[0], DEFAULT_ROUNDS, DEFAULT_CENTS);
  personSays(chat, "Only Nia");
  takeAnswer(chat, one, "Nia", "Noted", 1);
  const room = openRoom(book, [agents[0], agents[1]], 2, 10);
  startRoom(room);
  personRound(room, "Both of you");
  expect(chatHeard(chat)).toContain("Only Nia");
  expect(roomHeard(room)).not.toContain("Only Nia");
  stopOne(book, one);
  expect(chat.state).toBe("stopped");
  stopAll(book);
  expect(room.state).toBe("stopped");
});
