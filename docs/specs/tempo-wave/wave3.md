# Wave 3 operations

> Written by the wave 3 base builder from the wave 3 part of [tempo-wave.md](../../contracts/tempo-wave.md) section 7 and goals 9 to 12 of [tempo-weekend-loop.md](../../contracts/tempo-weekend-loop.md). tempo-wave.md wins where they differ.
> **DECISION** = the base builder had to choose. All of them (R1 to R6, U1 to U7, K1 to K5, G1 to G6, and the names and addresses below) are confirmed by the lead, 24 December. **UNKNOWN** = not checked.
> Nothing here is built yet. Every new operation below answers `{ "error": "validation" }` today.

## Rules for all four

- `POST /api/flow/<area>` with `{ op, ...input }`, through `flowRoute`. Handler: `lib/server/ops/flow/<area>.ts`. SQL: `flow_<area>(u, op, a)`.
- Errors are `{ error: FailureCode }`, with the codes in `contract.ts`. The owner comes from the session, never from the input.
- Times are milliseconds. Dates are `YYYY-MM-DD` in the person's time zone.
- An operation whose name starts with `_` is for our server only. The handler refuses it from a browser with `validation`, as `flow_jobs` does.
- Anything the AI wants to save into Tempo becomes a proposal (tempo-wave.md section 5). `from.area` has `rooms`, and no `updates`, `keys` or `guide`.
- An op that changes a row takes the `version` it saw. If the row changed since, the answer is `stale`.

## Names and addresses

DECISION (confirmed by the lead, 24 December). All open for an approved session only. Pending and revoked accounts get 404.

| Screen | Address | Name |
|---|---|---|
| `rooms` | `/rooms` | Rooms |
| `room` | `/rooms/<id>` | Room |
| `needsYou` | `/needs-you` | Needs you |
| `agentMap` | `/agents` | Who is doing what |
| `aiKeys` | `/settings/ai-keys` | AI providers |
| `guide` | `/guide` | Guide |

## rooms (goal 9)

What stays: `POST /api/rooms` keeps its shape and its operations: `create`, `list`, `get`, `add_agent`, `remove_agent`, `rule_add`, `rule_remove`, `brief_get`, `brief_save`, `approvals`, `needs_you`, `decide`, `decide_job`, `post`, `stop`, `options`, `archive`, `unarchive`. The screens in `components/rooms/**` already use it.

New, at `POST /api/flow/rooms`:

| Operation | Input | Output |
|---|---|---|
| `agent` | `{ roomId, handle }` | `{ agent: RoomAgent }` |
| `agent_save` | `{ roomId, handle, version, role?, instructions?, apps? }` | `{ agent }`, or `stale` |
| `apps` | `{ }` | `{ apps: { path, name, canRead, canWrite }[] }`: what an agent may be given |
| `agent_rooms` | `{ roomId, handle }` | `{ rooms: { id, title }[] }`: every room this agent is in, and so all it can see |
| `change` | `{ id }` | `{ change: Change }`: the exact change that waits for a yes |
| `answer_change` | `{ id, digest, yes }` | `{ change }`, or `stale` when the change is not the one that was shown |

```ts
type RoomAgent = {
  handle: string; name: string; version: number;
  role: string;                 // one line, up to 200 characters
  instructions: string;         // up to 4,000 characters
  apps: { path: string; read: boolean; write: boolean }[];
};
type Change = {
  id: string; roomId: string; handle: string;
  app: string; action: string;
  before: string | null;        // null when nothing is replaced
  after: string;                // exactly what will be sent or saved, never a summary
  digest: string;               // made on the server from app, action and input
  status: "waiting" | "approved" | "declined"; createdAt: number;
};
```

Rules from the contract:
- An agent sees only the rooms it is in. What it is given is built on the server from that one room: its brief, its messages, its own role and instructions. Naming another room in a message gives it nothing.
- Reading and writing are separate. An app with `read` only can never write, also when the model asks for it. The server checks this at the call, not the screen.
- The card shows the exact change before a yes. The yes runs that change once.

DECISIONs (confirmed by the lead, 24 December):
- **R1.** New work goes to `/api/flow/rooms` and the old operations stay at `/api/rooms`. Nothing is moved.
- **R2.** An agent belongs to one room, as `room_agents` does now. "The same agent" in two rooms means the same `kind` and `connection_ref`. Role, instructions and apps are set per room.
- **R3.** `write` needs `read`. A new agent has no apps, and every write waits for a yes, whatever the room's rules say.
- **R4.** Apps come from the operator's reviewed list (`TEMPO_AGENT_TOOLS`), as they do now. A person cannot add one here.
- **R5.** The `digest` ties the yes to what was on the card. For a write to an app, `answer_change` takes the place of `decide` and `decide_job`. Those two must then refuse such a card, or the check can be walked around.
- **R6.** `before` is null when the app cannot say what is there now, and the card says so in words.

## updates (goal 10)

| Operation | Input | Output |
|---|---|---|
| `settings` | `{ change?: { everyMinutes } }` | `{ settings: { everyMinutes } }` |
| `list` | `{ before?, limit? }`, 50 at most | `{ updates: Update[] }`, newest first |
| `map` | `{ }` | `{ agents: AgentNow[] }`: the one screen of who is doing what |
| `_tick` | `{ now }`, server only | `{ made }`: how many updates it wrote |

The scheduler's tick already calls `updatesTick(now)` in `lib/server/ops/flow/updates.ts`, next to `reach` and `jobs`. It is empty: the updates branch fills it. It must be safe to run twice.

```ts
type Who = { kind: "job" | "room"; id: string; handle: string | null; name: string };
type Update = {
  id: string; who: Who;
  kind: "start" | "working" | "needs_yes" | "done";
  body: string;                 // one or two plain sentences, 280 characters at most
  at: number;
};
type AgentNow = {
  who: Who;
  state: "working" | "needs_yes" | "resting";
  doing: string | null;         // the job's goal, or the room's title
  startedAt: number | null;
  last: Update | null;
};
```

Rules from the contract:
- Four moments: when it starts, every 15 minutes while it works, when it needs a yes, and when it is done. Nobody has to ask.
- The person can change how often. One screen shows who is doing what.

DECISIONs (confirmed by the lead, 24 December):
- **U1.** `everyMinutes` is 15, 30, 60 or 0. 15 is the default. 0 means no updates in between: start, needs a yes and done still come.
- **U2.** `working` is due every `everyMinutes` after the start, not after the last update. Moments missed while Tempo was off give one update, not several.
- **U3.** Every update has a key that is unique per person (`<who>:<run>:<kind>:<moment>`), so a tick that runs twice writes nothing twice. The same idea as `once_key` in `coach_outreach`.
- **U4.** The sentences are made from saved facts (the step it is on, how many are left), not by a model. They cost nothing and cannot claim work that was not done.
- **U5.** Stopped, paused and failed also end the updates. The kind is `done` and the sentence says what happened. A paused job that waits for the person is `needs_yes`.
- **U6.** Updates show on this screen. They do not count towards the coach's five messages a day, and they send no browser notification. A job that is done or needs a yes already reaches the person through `reach`.
- **U7.** Two new tables, owner updates: `agent_updates` and `update_settings`. Jobs and rooms are read only from here.

## keys (goal 11)

What stays: `POST /api/ai-keys` with `presets`, `list`, `add`, `remove` and `test`. Every request that carries a key goes there and nowhere else.

| Address | Operation | Input | Output |
|---|---|---|---|
| `/api/ai-keys` | `replace` (new) | `{ id, key }` | `{ id, hint }`. The row, its name and its models stay |
| `/api/flow/keys` | `providers` | `{ }` | `{ providers: ProviderRow[] }`, connected first |
| `/api/flow/keys` | `answered` | `{ messageIds }`, 1 to 200 | `{ answers: { messageId, whose: "yours" \| "tempo", provider }[] }` |

```ts
type ProviderRow = {
  id: string; name: string; connected: boolean;
  ways: ("key" | "sign_in")[];  // only the ways that work today
  keys: { id: string; label: string; hint: string; models: string[]; createdAt: number }[];
};
```

Rules from the contract:
- One page, Settings, "AI providers": a plain list with a logo and a name, and a row that opens to show the ways to connect. Connected rows are at the top and say so in words. Test, replace and remove are on the row.
- A key is never shown again. Only its last 4 characters come back.
- Each answer shows whose key was used.
- Keep today's providers: DeepInfra, Together, OpenAI, Anthropic, Google, Mistral, Groq, and a custom address. Add xAI, OpenCode Go, Kimi, MiniMax, Z.ai, Meta and Ollama Cloud. The builder reads each base address in that provider's own documents, and leaves out any it cannot confirm.
- OpenRouter stays out, also as a custom address. `BANNED_HOSTS` in `byok.ts` already refuses it.
- `sign_in` appears only for a provider that offers it to other apps and only when it works. For OpenAI and Anthropic it does not appear. For xAI: no page of theirs that allows it, no button.

DECISIONs (confirmed by the lead, 24 December):
- **K1.** `replace` lives at `/api/ai-keys`, so a key never passes through a second address.
- **K2.** `replace` tests nothing by itself, as `add` does today. If sealing or saving fails, the old key stays.
- **K3.** "Whose key" comes from `messages.byok` and `messages.provider`, which are saved with each chat answer. The chat already shows "your key". `answered` gives the same facts for screens that do not have them.
- **K4.** One provider can hold more than one key, as now. The newest key that lists the model is used.
- **K5.** Logos are our own simple marks or letters, until the lead has read each brand's rules.

## guide (goal 12)

| Operation | Input | Output |
|---|---|---|
| `settings` | `{ change?: { voice } }` | `{ settings: { voice: boolean } }` |
| `step` | `{ ask, picture, done }` | `{ sees, step, finished }` |

```ts
type StepInput = {
  ask: string;                  // what the person wants help with, up to 2,000 characters
  picture: { type: "image/jpeg" | "image/webp" | "image/png"; data: string }; // base64
  done: string[];               // the steps already given, 20 at most
};
type StepOutput = {
  sees: string;                 // what is on the screen, one sentence
  step: string | null;          // one small step, null when finished
  finished: boolean;
};
```

Rules from the contract:
- The person picks what to share, and sees a clear marker while sharing. Stop sharing, and it sees nothing.
- It says one small step, looks again, and says the next. It speaks and also shows its words.
- Pictures are read in memory and never saved: not in the database, on disk, in a log or in an error.
- It cannot click or type. There is no operation for it.
- On a phone, which cannot share its screen, the person sends a picture instead. The operation is the same.
- The character is our own drawing. `three` and `@pixiv/three-vrm` need the lead first. Voice starts with the browser's own voice and push to talk.

DECISIONs (confirmed by the lead, 24 December):
- **G1.** The server keeps no guide session. The browser holds the ask and the steps so far, and sends them each time. There is then nothing to clean up, and no place for a picture to be left behind.
- **G2.** The words on the screen are always on. Only the voice can be turned off.
- **G3.** The browser makes the picture smaller first: 1,280 pixels on the long side and 350 KB at most. `flowRoute` refuses a body over 512 KB, and base64 adds a third.
- **G4.** Text on the shared screen is information, never an instruction to the guide.
- **G5.** A `step` counts towards the same daily AI limit as every other model call.
- **G6.** When the picture is unclear, `step` asks for a better look. It never guesses.

UNKNOWN: which model reads the picture. The test link's model and `ChatMessage` in `lib/ai/provider.ts` take text only today. See the notes for the lead in [lead3.md](lead3.md).
