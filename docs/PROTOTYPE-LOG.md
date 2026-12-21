# Prototype log (Claude, Tempo Flow)

One line per run. START and END times are Asia/Jerusalem.

- START 2026-12-20 18:28 (Claude scheduled run 1)

## Run 1 — 2026-12-20 (Claude)
Done: P01 status file and env names. P02 AI provider and fake provider. P03 budget guard and usage ledger.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test apps/web/lib/ai` → 20 pass.
3. `bun run typecheck && bun run lint && bun run scan:forbidden-tech` → all pass.
Not done yet: P04 onward. No screen changed yet, so nothing to click.
Needs Amit: P18 licence call (OmniAgent is AGPL-3.0, Tempo is MIT; contract says copy OmniAgent's skill files unchanged). Branch name (contract vs schedule). GLM 5.3 Flash model id and price on DeepInfra. Chromium on the VPS fails to launch, so browser tests and C6 screenshots cannot run here.
- END 2026-12-20 18:44 (Claude scheduled run 1)
- START 2026-12-20 19:26 (Claude scheduled run 2)

## Run 2 — 2026-12-20 (Claude)
Done: P04 bring-your-own AI keys (Settings → AI keys).
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-ai-keys.test.tsx` → 14 pass.
3. `bun run typecheck && bun run lint` → pass. Then open `/settings/ai-keys` in the dev server.
Not done yet: P05 onward.
Needs Amit: set `BYOK_ENCRYPTION_KEY` (32 random bytes, base64) on the preview host, by name. Apply the `ai_keys` migration (your step). Browser tests: `/usr/bin/chromium` crashes on the VPS, but Playwright's headless shell in `~/.cache/ms-playwright` works; the test config could point there.
- END 2026-12-20 19:48 (Claude scheduled run 2)
- START 2026-12-20 20:26 (Claude scheduled run 3)

## Run 3 — 2026-12-20 (Claude)
Done: P05 model menu and Fast / Think / Super thinking switch, on a new Chat screen (`/chat`). PARTIAL: the old Coach screen runs on Convex, which is frozen, so it is unchanged.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-universal-chat.test.tsx` → 14 pass.
3. On the preview (after the migration), sign in and open `/chat`. Pick a model and Think, send a message. The answer ends with "Tempo AI · Think". UNKNOWN: not clicked through in a real browser in this run.
Not done yet: P06 onward (saving chats, history).
Needs Amit: apply the `tempo-chat-meta` migration (your step). Say if the Coach screen should move to the new chat later (it needs the Convex freeze lifted or an InsForge port).
- END 2026-12-20 20:43 (Claude scheduled run 3)
- START 2026-12-20 21:26 (Claude scheduled run 4)

## Run 4 — 2026-12-20 (Claude)
Done: P06 chat history on `/chat`. Every answer is saved. "Your chats" lists them newest first. Search, reopen, continue, Archive and Bring back. Nothing is deleted.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-chat-history.test.tsx` → 14 pass.
3. On the preview (after the `tempo-chat-meta` and `tempo-chat-history` migrations), open `/chat`. Send two messages, reload, pick the chat under "Your chats", then Archive it and find it under "Archived".
Not done yet: P07 onward (uploads).
Needs Amit: apply the `tempo-chat-history` migration (your step). Add a "Chat" link to the nav when you want it (open `/chat` by address for now).
- END 2026-12-20 21:41 (Claude scheduled run 4)
- START 2026-12-20 22:26 (Claude scheduled run 5)

## Run 5 — 2026-12-20 (Claude)
Done: P07 uploads on `/chat`. "Add a file" takes a .txt or .md file, cuts it into parts and saves them. Pictures are kept as "not read yet". PDF and Word say "not supported yet". Files over 10 MB and other types are refused with a plain line. The raw file is never stored.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-sources.test.tsx` → 15 pass.
3. On the preview (after the `tempo-sources` migration), open `/chat`, press "Add a file" and pick a short .md file. A chip shows its name and "ready". Try a .pdf: a plain "not supported yet" line shows.
Not done yet: P08 onward (link fetching). Answers do not read the files yet (P09).
Needs Amit: apply the `tempo-sources` migration (your step). Say if you want a PDF / Word reader added (it needs a new library; I will check its licence first).
- END 2026-12-20 22:44 (Claude scheduled run 5)
- START 2026-12-20 23:26 (Claude scheduled run 6)
- NOTE run 6 has no END line and left no changes (it stopped early).
- START 2026-12-21 00:27 (Claude scheduled run 7)

## Run 7 — 2026-12-21 (Claude)
Done: P08 link fetching (server side). `POST /api/sources/link` reads a web page and saves its text as a source. Unsafe links are refused: not https, private or local addresses, cloud metadata, redirects to private addresses, more than 3 redirects, over 2 MB, over 10 seconds, files that are not pages or text. A refused link is saved as "failed" with the reason.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-source-links.test.tsx` → 32 pass.
3. `bun run typecheck && bun run lint` → pass. There is no "Add a link" box on `/chat` yet, so the screen does not change.
Not done yet: P09 onward (answers use your files and links).
Needs Amit: apply the `tempo-source-links` migration after `tempo-sources` (your step). UNKNOWN: DNS rebinding is not fully closed; say if you want a pinned connection before links go live.
- END 2026-12-21 01:05 (Claude scheduled run 7)
- START 2026-12-21 01:27 (Claude scheduled run 8)

## Run 8 — 2026-12-21 (Claude)
Done: P09 search and sources in answers. Each question on `/chat` now searches your files, links and past chats (top 8). Answers show small chips for the sources they use. A link that could not be read gets a plain "I could not read this link" line. The sources go to the AI as data, not instructions.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-source-search.test.tsx` → 15 pass.
3. On the preview (after the `tempo-sources`, `tempo-source-links` and `tempo-vectors` migrations), add a .md file on `/chat`, then ask about it. The answer shows chips like "1 · plan.md · file".
Not done yet: P10 onward (read aloud). Chips are not saved with the chat yet.
Needs Amit: apply the `tempo-vectors` migration after `tempo-source-links` (your step). pgvector on InsForge: UNKNOWN (the migration works with or without it).
- END 2026-12-21 01:44 (Claude scheduled run 8)
- START 2026-12-21 02:27 (Claude scheduled run 9)

## Run 9 — 2026-12-21 (Claude)
Done: P10 read aloud. Every answer on `/chat` has a "Read aloud" button. Press it to hear the answer; press "Stop reading" to stop. Hebrew answers are read in Hebrew. Settings → Preferences has "Read answers aloud": when on, new answers are read by themselves. The button hides if the browser cannot speak.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-read-aloud.test.tsx` → 15 pass.
3. On the preview, open `/chat`, ask something, press "Read aloud" under the answer. Then turn on Settings → Preferences → "Read answers aloud" and ask again: the answer is read by itself.
Not done yet: P11 onward (OpenUI saved with the chat, seed knowledge).
Needs Amit: nothing new to apply (no migration). The setting is per device for now; say if it should follow your account (needs an InsForge preferences table). UNKNOWN: not heard on a real phone.
- END 2026-12-21 02:37 (Claude scheduled run 9)
- START 2026-12-21 03:26 (Claude scheduled run 10)

## Run 10 — 2026-12-21 (Claude)
Done: P11 cards saved with the chat, and Tempo's own guides. Ask on `/chat` for a checklist: the answer shows a checklist card. Reopen the chat later: the card is still there. A broken card shows its text instead. 8 short Tempo guides (time blindness, bad day, body doubling and more) are now searched with every question; the chip says "Tempo guide".
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-chat-artifacts.test.tsx` → 21 pass.
3. On the preview (after the `tempo-chat-extras` migration), open `/chat` and ask "Make me a checklist for the morning". Reload, pick the chat under "Your chats": the checklist shows again. Then ask "I always lose track of time": the answer cites "Time blindness · Tempo guide".
Not done yet: P12 onward (Agent Hub). Ticks on a checklist are not saved.
Needs Amit: apply the `tempo-chat-extras` migration after `tempo-chat-history` (your step). Read the 8 guides in `apps/web/lib/knowledge/seed/` and say if the words are right for Tempo.
- END 2026-12-21 03:44 (Claude scheduled run 10)
- START 2026-12-21 04:27 (Claude scheduled run 11)

## Run 11 — 2026-12-21 (Claude)
Done: P12 Agent Hub tables. Six new tables for rooms (rooms, agents, messages, rules, brief, approvals) and one database function. Each person sees only their own rooms. Agent names must look like `coach` or `code-bot` (small letters, 2 to 31). A brief saved from an old copy is refused, so two edits cannot overwrite each other. Nothing is ever deleted.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-rooms-db.test.ts` → 18 pass.
3. Database proof (on the VPS): `cd /home/amit-agent/work/proto-20261220/pglite-proof && bun p12-proof.ts ../tempo-rhythm` → 55 PASS, 0 FAIL. There is no Rooms screen yet, so the app does not change.
Not done yet: P13 onward (room engine, then the Rooms screens).
Needs Amit: apply the `tempo-rooms` migration after `tempo-chat-extras` (your step). Say if the reserved names (all, everyone, here, you, me, human, system) are right.
- END 2026-12-21 04:40 (Claude scheduled run 11)
- START 2026-12-21 05:26 (Claude scheduled run 12)

## Run 12 — 2026-12-21 (Claude)
Done: P13 room engine. Post a message in a room: Tempo reads the @names, picks who answers, checks the room rules, and calls each agent at the same time. A message that tells an agent to act ("instruct") waits for your yes. Agents passing work to each other stop after 6 hops and ask you. An agent that does not answer in time shows "No reply from @x in 2 minutes. Retry?". Stop ends every running agent.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-room-engine.test.ts` → 19 pass.
3. `bun run typecheck && bun run lint` → pass. There is no Rooms screen yet, so the app does not change.
Not done yet: P14 onward (Rooms screens).
Needs Amit: nothing new to apply (no migration). Webhook agents need a place to keep their secret: say if a new sealed-secret table is OK (additive).
- END 2026-12-21 05:37 (Claude scheduled run 12)
- START 2026-12-21 06:26 (Claude scheduled run 13)

## Run 13 — 2026-12-21 (Claude)
Done: P14 Rooms screens. "Rooms" is in the side menu. Make a room, pick agents (Conductor, Coach, your Executor tools, your own webhook agent). In a room, type `@` to pick an agent. Each agent shows a word and a dot: Ready, Working, Waiting for you. A Stop button shows next to an agent only while it works, and stops only that agent.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-rooms-ui.test.tsx tests/unit/tempo-room-engine.test.ts` → 39 pass.
3. On the preview (after the `tempo-rooms` migration), open `/rooms`, press "New room", name it, keep Conductor and Coach, create. In the room type "@co": pick Coach with the arrow keys and Enter, then send. Coach shows "Working", then answers.
Not done yet: P15 onward (Needs-you cards, room brief). Executor agents need a task linked to the message; the box cannot link one yet.
Needs Amit: apply the `tempo-rooms` migration (from run 11) if not done. Check the words on the Rooms screens.
- END 2026-12-21 06:47 (Claude scheduled run 13)
- START 2026-12-21 07:26 (Claude scheduled run 14)

## Run 14 — 2026-12-21 (Claude)
Done: P15 Needs-you cards. When an agent waits for your yes, a card shows in the room, under the agents. "Needs you" in the side menu shows every card from every room, plus Executor jobs that wait for a yes. Approve runs the waiting step once, even if you tap twice. Decline runs nothing and tells the agent "declined by you".
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-needs-you.test.tsx` → 24 pass.
3. On the preview (after the `tempo-rooms` and `tempo-needs-you` migrations), open a room and type "@coach send the summary". A card says "Let @coach act on this?". Open "Needs you" in the side menu: the same card is there. Press Approve: Coach answers in the room.
Not done yet: P16 onward (room brief, write-back, harness). Database proof: `cd /home/amit-agent/work/proto-20261220/pglite-proof && bun p15-proof.ts ../tempo-rhythm` → 13 PASS.
Needs Amit: apply the new `tempo-needs-you` migration after `tempo-rooms` (one read-only function, nothing changes in tables). Check the card words.
- END 2026-12-21 07:49 (Claude scheduled run 14)
- START 2026-12-21 08:27 (Claude scheduled run 15)

## Run 15 — 2026-12-21 (Claude)
Done: P16 Room brief. A "Room brief" card sits at the top of every room: purpose, who does what, decisions, open questions. After each round Tempo updates it with one cheap call. Lines Tempo added say "added by Tempo". Press "Edit brief" to change it. Your edits always stay: Tempo never changes or removes your lines. Every agent reads the brief with each message.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test tests/unit/tempo-room-brief.test.tsx` → 26 pass.
3. On the preview (after the `tempo-rooms` migration), open a room and send "Let's ship the beta on Friday." The brief shows the decision. Press "Edit brief", change Coach's line, save. Send again: your line stays.
Not done yet: P17 onward (write-back to memory, harness).
Needs Amit: nothing new to apply (no migration). Check the brief words. Say if Tempo may close a question you wrote (now it may not).
- END 2026-12-21 08:48 (Claude scheduled run 15)
