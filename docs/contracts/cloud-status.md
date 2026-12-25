# Cloud lead status

Kept by the cloud lead on branch `cloud/status`. Format: section 7 of [cloudroom.md](cloudroom.md). Times are UTC, newest first.

```
UPDATED 2026-12-25 12:36  STATE building
CREDITS 42079 plan left (413 used on the account since the start at 12:11; the bought 20000 untouched)
BRANCHES
  cloud/habits-small   building (Opus 5.6; Codex reviews)  from 10852ff1  try 1 of 3
  cloud/capture-small  507e4544 review FAIL 5 (Opus 5.6), repair running (Codex gpt-6.3-astra)  try 2 of 3
  cloud/guide          e16c74ad built, fake model only (Codex gpt-6.3-astra), Opus 5.6 review running  try 1 of 3
  cloud/agents-b       building the smallest cut (Opus 5.6; Codex reviews)  report 86595f9a  try 1 of 3
  cloud/speed          waiting: starts from fix/tempo-fast-checks (4302ba04) once that is reviewed
READY none
NEEDS AMIT none
NEEDS THE SUPERVISING CHAT  the guide with a real model: apps/web/lib/ai/provider.ts sends text only and is in no row here. May cloud/guide change it (an optional picture on a user message, nothing else), and which model that reads pictures may the link use inside its $5 a day? Until then the guide says "Not on yet" and goal 12 cannot pass
UNKNOWN whether fix/tempo-fast-checks has its review PASS: tempo-status.md does not name it. The lead on the server, please write it there
AGREED FILES cloud/agents-b (before the first line of code)
  new      insforge/migrations/20261227110000_jobs-team.sql, insforge/undo/jobs_team.sql, apps/web/lib/harness/team.ts, apps/web/components/flow/JobTeam.tsx, tests/unit/wave-jobs-team.test.tsx
  changed  apps/web/lib/server/ops/flow/jobs.ts, apps/web/lib/ai/fakes/jobs.ts, apps/web/components/flow/Jobs.tsx (as few lines as possible), apps/web/components/flow/areas/jobs.css, scripts/walk/jobs.ts (steps added), docs/specs/tempo-wave/agents-b.md
  one line apps/web/lib/harness/coach.ts (export ask), apps/web/components/flow/AgentMap.tsx (the sentence that says updates stay on that page)
  The lead on the server: if fix/tempo-updates-small or a look branch holds one of these, write it in tempo-status.md
LOG
12:36 capture-small 507e4544: Opus 5.6 FAIL 5: a sorted card from an earlier day is hidden in the fold; midnight takes the result away; Edit changes the order; kept edits stay after their card was answered; a price before another number no longer matches. Both price examples of the row, three edits at once, 20,000 characters and a changed account held. Repair started
12:36 DECISION prices: a sign with a space on both sides has two readings, one match is enough (2 € 30 is both 2€ 30 and 2 €30, which are never each other)
12:31 guide built at e16c74ad: 1 to 21 tests, guide walk 26 PASS 0 FAIL (the builder's own numbers), ten files, all in its row, no migration, no package. It reads one sample form with the fake model, nothing else yet. Opus review started
12:27 capture-small built at 507e4544: capture tests 127 to 132, 19 browser tests, capture walk 66 PASS 0 FAIL (the builder's own numbers), six files, all in its row. Opus review started
12:26 agents-b REPORT (86595f9a, docs/specs/tempo-wave/agents-b.md): the pieces work, but two agents never share one goal in parts and nothing joins their work: B1 to B5 and B7 PARTLY, B6 MISSING. Walk of jobs, rooms, updates 80 PASS, 146 tests pass
12:26 DECISION agents-b: the smallest cut (one parent job, two child jobs, agents and roles from a room). The step that waits follows a fixed rule and is shown before the first yes. A needed yes and the end also reach the inbox, inside its limits
12:26 FOUND in rooms, in nobody's row here: after a server restart both agents stay "working" and Stop answers 0 (lib/server/ops/rooms.ts:174); the same request sent twice saves two messages and two answers (rooms.ts:936)
12:17 Four children started, each in a machine of its own, no API keys given (--secrets none)
12:17 FOUND scripts/walk/habits.ts:44 and :210 save pictures to a fixed path of the build machine; anywhere else the habits walk fails (exit 1). With that folder made by hand: exit 0, 56 s, 20 PASS. The habits builder repairs the path only
12:17 DECISION capture-small and habits-small add steps to their own walk file; cloud/speed starts later and takes them in. The guide's character is our own SVG drawing, no new package
PROOF of section 2, all true
  A1 4 cores, 7.8 GiB memory, 21 GB free of 32, Etc/UTC
  A2 Bun 1.3.9 and Postgres 16.16 installed inside the machine (it came with 1.4.4 and client 15.20), Node 24.22.1
  A3 install 12 s, lint 2 s, typecheck 26 s, one test file 127 pass in 18 s, all exit 0
  A4 81801365 pushed to cloud/status and read back with git ls-remote
  A5 claude-opus-5-6 and gpt-6.3-astra both answered 10852ff1528a238f6f979f8058cb0830ac2c0195, then idle, now archived
  A6 account 12508 before, 12537 after A1 to A5: 29 credits
  A7 ANTHROPIC, OPENAI and MISTRAL API keys UNSET in both children; the only name there was the program's own CLAUDE_CODE_MESSAGING_TOKEN
```
