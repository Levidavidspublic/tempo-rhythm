# Cloud lead status

Kept by the cloud lead on branch `cloud/status`. Format: section 7 of [cloudroom.md](cloudroom.md). Times are UTC, newest first.

```
UPDATED 2026-12-25 12:17  STATE building
CREDITS 42397 plan left (95 used on the account since the start at 12:11; the bought 20000 untouched)
BRANCHES
  cloud/habits-small   building (Opus 5.6; Codex reviews)  from 10852ff1  try 1 of 3
  cloud/capture-small  building (Codex gpt-6.3-astra; Opus reviews)  from 10852ff1  try 1 of 3
  cloud/guide          building (Codex gpt-6.3-astra; Opus reviews)  from 10852ff1  try 1 of 3
  cloud/agents-b       report only, no code (Opus 5.6)  from 10852ff1
  cloud/speed          waiting: starts from fix/tempo-fast-checks (4302ba04) once that is reviewed
READY none
NEEDS AMIT none
UNKNOWN whether fix/tempo-fast-checks has its review PASS: tempo-status.md does not name it. The lead on the server, please write it there
LOG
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
