# Tempo Flow browser walk

22 December 2026 · [draft #2334](https://github.com/Levidavidspublic/tempo-rhythm/pull/2334) at `45ac93b3` · [prototype #2333](https://github.com/Levidavidspublic/tempo-rhythm/pull/2333)

## What gets in the way, worst first

1. **An approved user cannot get from the beta workspace to the new screens.** Sign in, finish onboarding and open `/chat`, `/rooms`, `/needs-you` or `/settings/ai-keys`. All four return 404. The Flow menu omits them. The full app sends the same user back to sign-in at `/chat`. Its proxy requires a matching legacy identity. The walk reports these failures before the local identity server pairs the account. Opening the prototype from a normal beta login needs an access and routing decision.
2. **The example in P15 does not by itself ask for approval.** RoomView sends `post` without a verb. The engine defaults to `chat`, while `instruct` needs approval by default. Typing “@coach send the summary” does not change the verb. No rule editor is offered here. The walk sets one disposable database rule for chat addressed to Coach after room creation. The two messages, the resulting cards and both decisions use the real UI.
3. **Chat is easy to miss even in the full app.** The sidebar has Coach, Rooms and Needs you. Coach and its history are separate from universal chat. To find an uploaded source or an archived conversation, go directly to `/chat` and use Your chats.
4. **A committed day still says “No plans yet.”** Reload Plan my day after saving an intention. The intention survives, but the adjacent schedule uses this empty message when there are no events or time blocks. It is easy to read it as a failed save.
5. **Saving a key leaves the form filled in.** The list shows the new entry, but the same name and models remain in the add form. The walk clears the masked field and removes the disposable entry. It never presses Test.

No app screens, access rules or migrations changed. The extra identity and room rule exist only in the disposable fixture.

## Repeat locally

Use a clean checkout without web env files. Run as an unprivileged user with Node, Bun 1.3.9, OpenSSL, Chromium and PostgreSQL server tools on PATH. Playwright's installed Chromium also works as a fallback. Run `bun install --frozen-lockfile` once. On Linux x64 without system Postgres, these are the optional server binaries used here, installed outside the repo.

```sh
npm install --prefix "$HOME/.local/tempo-pg" @embedded-postgres/linux-x64@17.5.0-beta.15
export PG_BIN="$HOME/.local/tempo-pg/node_modules/@embedded-postgres/linux-x64/native/bin"
```

From the repo root run

```sh
bun scripts/tempo-walk.ts
```

The command builds the web app with InsForge selected, starts a private Unix-socket database, applies the local harness stub and all migrations as in the harness, and launches two copies of the same build on loopback. Keep ports 3219 (beta), 3220 (app), 47119 (fake InsForge) and 47120 (fake legacy identity) free. The database and local TLS certificate are temporary. Each width gets a fresh browser context and a different invented account. A second verification form submits the consumed OTP without requesting a replacement. The mock legacy issuer checks the existing session and approval, then the app checks the matching identities. The walk passes no auth bypass flags.

The command prints a result per step and exits nonzero for any FAIL or NOT RUN. It writes masked JPEG screenshots, `results.json` and `diagnostics.txt` to a fresh ignored `playwright-report/tempo-walk-*` directory. Diagnostics record location and error category without console payloads, request bodies or query strings. Network aborts during navigation and blocked sockets are included. A failed diagnostics check is separate from the outcome of each UI action.

## Results

**158 PASS, 12 FAIL, 0 NOT RUN.** Build, database, servers and browser all passed. The two browser runs saved 164 screenshots. Each menu step checks the destination, heading, loaded content and horizontal fit. It does not exercise every control. The four beta probes and the OTP-only probe measure direct access. The subsequent prototype actions use the paired local identity.

| Step | 1280 × 900 | 390 × 844 |
| --- | --- | --- |
| pending | PASS | PASS |
| replay form | PASS | PASS |
| sign-in | PASS | PASS |
| verify | PASS | PASS |
| wrong code | PASS | PASS |
| login | PASS | PASS |
| used code | PASS | PASS |
| onboarding | PASS | PASS |
| add task | PASS | PASS |
| edit task | PASS | PASS |
| plan | PASS | PASS |
| reload plan | PASS | PASS |
| add note | PASS | PASS |
| edit note | PASS | PASS |
| today | PASS | PASS |
| brain-dump | PASS | PASS |
| daily-note | PASS | PASS |
| week | PASS | PASS |
| calendar | PASS | PASS |
| tasks | PASS | PASS |
| tasks/priority | PASS | PASS |
| tasks/energy | PASS | PASS |
| tasks/checklists | PASS | PASS |
| projects | PASS | PASS |
| notes | PASS | PASS |
| notes/new | PASS | PASS |
| journal | PASS | PASS |
| templates | PASS | PASS |
| templates/builder | PASS | PASS |
| templates/sketch | PASS | PASS |
| habits | PASS | PASS |
| routines | PASS | PASS |
| goals | PASS | PASS |
| goals/progress | PASS | PASS |
| tracking | PASS | PASS |
| movement | PASS | PASS |
| breathwork | PASS | PASS |
| insights | PASS | PASS |
| activity | PASS | PASS |
| coach | PASS | PASS |
| history | PASS | PASS |
| settings/memory | PASS | PASS |
| settings/memory/import | PASS | PASS |
| settings/nags | PASS | PASS |
| modules | PASS | PASS |
| marketplace | PASS | PASS |
| study | PASS | PASS |
| search | PASS | PASS |
| command | PASS | PASS |
| empty-states | PASS | PASS |
| notifications | PASS | PASS |
| settings | PASS | PASS |
| settings/profile | PASS | PASS |
| settings/preferences | PASS | PASS |
| settings/integrations | PASS | PASS |
| settings/privacy | PASS | PASS |
| ask-founder | PASS | PASS |
| beta chat | FAIL — HTTP 404 | FAIL — HTTP 404 |
| beta rooms | FAIL — HTTP 404 | FAIL — HTTP 404 |
| beta needs-you | FAIL — HTTP 404 | FAIL — HTTP 404 |
| beta settings/ai-keys | FAIL — HTTP 404 | FAIL — HTTP 404 |
| OTP alone | FAIL — redirect /sign-in | FAIL — redirect /sign-in |
| paired identity | PASS | PASS |
| chat | PASS | PASS |
| upload | PASS | PASS |
| fake answer | PASS | PASS |
| citation | PASS | PASS |
| read aloud | PASS | PASS |
| history reopen | PASS | PASS |
| archive | PASS | PASS |
| rooms | PASS | PASS |
| create room | PASS | PASS |
| approval rule | PASS | PASS |
| mention | PASS | PASS |
| needs-you | PASS | PASS |
| approve | PASS | PASS |
| decline | PASS | PASS |
| settings/ai-keys | PASS | PASS |
| enter key | PASS | PASS |
| remove key | PASS | PASS |
| logout | PASS | PASS |
| protected page | PASS | PASS |
| diagnostics | FAIL — diagnostics 150 events | FAIL — diagnostics 147 events |

At 1280 px the 150 events were 134 aborted requests, 8 blocked sockets, 4 HTTP 404 responses and their 4 console errors. At 390 px the 147 events were 132 aborts, 7 blocked sockets, the same 4 HTTP errors and their 4 console errors. The walk blocks sockets deliberately and Chromium cancels requests during navigation. These counts vary by run. No other HTTP errors or uncaught page errors were recorded.

## Coverage against #2333

| Items | What the browser proves | What remains outside this walk |
| --- | --- | --- |
| P01–P04 | Local build, fake provider response, disposable key form | Env inventory, retries, budget limits, live prices, provider validation and key isolation |
| P05–P06 | Universal chat, saved history, reopen and archive | Coach integration is still partial in #2333. Model switching, all intensities, search, continuation and Bring back need separate checks |
| P07–P09 | Plain text upload, file chip and cited answer | Markdown, images, size and type rejection, links and vector search. P08 has no link box and the walk makes no live requests |
| P10–P11 | Read aloud control on a fake answer | Audio, Hebrew voice, auto-read, saved cards and guide retrieval |
| P12–P14 | Create a room with built-in agents and post two mentions | Owner isolation, hop limits, timeouts, Stop, webhooks and Executor task linking |
| P15–P16 | Two rule-triggered cards, approve one and decline the other | Executor inbox jobs, concurrency and automatic brief updates or edit conflicts |

The PR lists work through P16. Its [status file](tempo-prototype-20261221.md) also names P17–P26. Memory write-back, the harness, Hub workers, writing and wellness tools and wrap-up remain separate. This walk contributes browser evidence for P25. It does not establish completion of the full contract or preview readiness.
