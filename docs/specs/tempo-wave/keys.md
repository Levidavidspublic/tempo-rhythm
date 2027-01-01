# Wave 3 keys: results

status: ready for review (attempt 3 of 3)
branch: wave3/tempo-keys  base: ebc5e48  code: 07efde5 (the commit with this file follows it)

The builder does not mark this work as passed. A reviewer does.

## Fix round 2 (attempt 3 of 3)

The wave branch `proto/tempo-wave-20261223` was still at 65e8a62, which round 1 had merged. There was nothing new to merge.

**The fault.** After a lost answer, every `changed` made the page read the list and replace the key with the version it had just read. So an old tab could write over a key that somebody had put there since. That path is gone.

| Case, when a form is sent again | What the database does | What the page says |
|---|---|---|
| The very same form, and its row is still there | The key and its version stay as they are | "Connected. The key works." |
| A changed form, and the row is still what this same form made | The new form takes its place, version + 1 | "Connected. What you sent before was saved too, and this took its place." |
| Somebody replaced the row since, form changed or not | Nothing | "The key you sent before was changed somewhere else. Nothing was saved now. To use what you typed, press Replace on that key." The row is shown as it is now |
| Somebody removed it since | Nothing | "... was removed somewhere else ...", and the row is off |

- **Decided in the write.** Each condition stands in the `update` itself: not removed, still marked as this form's own, and a later send than the last one seen. If another tab has the row at that moment, the update waits, and then looks at the row as that tab left it. `replace` and `remove` have their version check in the write in the same way.
- **A late send.** The page counts the sends of a form (`turn`), and the row keeps the highest one (`form_turn`, new). An older send that arrives last changes nothing. For the same form again, only this count can move.
- **Pressing again.** "Try it and connect" gives the same answer each time and writes nothing. What was typed stays, also the key, in the field that hides it. To write over the key, the person presses Replace on the row, types the key there, and that sends the version on the screen.
- **A new button, only in the last two cases:** "Save it as a new key". A removed key has no Replace, so without it the form would lead nowhere. It adds a key and writes over nothing. As with "Add another key", the newest key answers first when two have the same model.
- **Removing.** The page always sends the version it showed. It now reads the versions before the rows, so it can't send a version newer than what is on the screen. A key without a known version answers `stale`. The older shell's form (`settings/AiKeys.tsx`) removed without a version; it sends one now.

### Tests

One order each: `a save whose answer was lost` in `wave-keys.test.tsx`, a new block in `keys-wave3.sql`, and four new walk steps, each with two tabs of one browser, at 390 and 1280, with the rows read back.

| Order | Walk step |
|---|---|
| A loses the answer, B replaces, A again: the same, and changed | `two tabs: replaced elsewhere after a lost answer` |
| The same, and B removes | `two tabs: removed elsewhere after a lost answer` |
| Nobody else: the same, and changed | `a lost answer, nobody else, the same form again`; `a lost answer, then another key and model` |
| Both at once, and an old tab that removes | `two tabs at the same moment, and an old tab that removes` |
| Both at once, for certain: the second write waits on the first in Postgres, five orders | `two writes at the same moment, in the database` (stand-in walk) |

**Tests that I changed, and why.** None removed, skipped or loosened.

1. `saved, then removed in another tab: a new key…` asked for the old rule: an unchanged retry made a new key. Your decision says that nothing is written. It is now `removed elsewhere: it stays gone, until the person says that it is a new key`, for four forms.
2. `the answer to the replacement is lost too` lost the answer to `replace`. The page now sends `add` there, so the test loses that one. What it expects is the same.

**The review's "Should fix".** It has none beyond the regression above. From its unknowns I added the octal address (`0177.0.0.1`), which was refused already.

### Checks

Through `heavy`, one at a time, Bun 1.3.9, at 07efde5.

| Command | Exit | Result |
|---|---:|---|
| `bun run lint`, `bun run typecheck` | 0 | |
| the three test files that import the changed files | 0 | 185 pass, 0 fail |
| all 62 migrations, `keys-wave3.sql`, then undo, migration and fixture twice, port 55580 | 0 | the fixture passed all 3 times. A row from before the undo is still there after it |
| `TEMPO_WALK_AREAS=keys bun scripts/tempo-walk.ts` | 0 | 42 PASS, 0 FAIL, at 1280 and 390. `playwright-report/tempo-walk-UYObFD/` (not committed) |
| `TEMPO_WALK_KEEP_BUILD=1 bun scripts/walk/keys.ts`, production build under Node | 0 | 34 PASS, 0 FAIL. `playwright-report/tempo-keys-AEWQ5W/` (not committed) |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | 10 pass, 0 fail |
| `env -u CLAUDECODE bun run test`, the whole command | 0 | browser suites, then 5604 pass, 3 todo, 0 fail in 455 files. The Jobs test "a corrected retry" passes |
| `scan:forbidden-tech`, `scan:ram-only-audit`, `scan:design-tokens`, `check:notices` | 0 | |

### For the lead

1. In the API, `version` is still optional for `replace` and `remove`, as `wave3.md` has it. Both forms in the app send it. A page that was open since before this version, or a script, can still write without it. To close that too, make it required in `wave3.md`.
2. `replace` still takes a whole form. No page uses that any more.
3. The words for the last two cases are on the screen in the middle of a step, so no picture shows them. The walk checks there that nothing is cut off, hidden or sideways.

## Fix round 1 (attempt 2 of 3)

M2 is as fix round 2 has it, where the two differ.

The wave branch `proto/tempo-wave-20261223` (65e8a62) is merged in, without conflicts.

| Point | What it does now | Evidence |
|---|---|---|
| M1 only a real answer is a yes | The whole answer has to parse, with a first choice in `choices` and no `error`. An `error` is read like the matching failure, also with HTTP 200: by its number, else by its words. Everything else is `unclear`: "The provider answered, but not in a way we can read, so we can't tell if this key works", and on replace "The old key stays." Longer than 64,000 characters, or cut: no yes. Empty text is a yes | tests `with 200: …` (27) and `the connection breaks in the middle`; walk `test and replace`: an error with 200 and a cut answer on replace, the row is the same, version 1 |
| M2 a changed form after a lost answer | The form keeps its number until a save is answered. The database keeps a mark of what the form held (an HMAC made with the server key, never sent out). Same number, same content: the same key. Anything else: `changed`, nothing written. Then the page reads the list: the first save is there, so the new form takes its place with that version, and the page says so; it is not there, so it is a new save. The new input is always tested first. If it does not work, the page says whether the first one was saved | tests `the same form number with something else in it` (8), `a save whose answer was lost` (11), also when the first save arrives after the second; `keys-wave3.sql`; walk `a lost answer, then another key and model`, with and without a wrong key in between |
| M3 one lookup, one address | `sendTo(address)` in `byok.ts` connects to that address with `node:https`. The name stays for the certificate and the Host header. No second lookup, no redirect. `provider.ts`: an endpoint may bring `send`, used only with a person's own key, so the budget guard still sees every send of Tempo's keys | tests `the connection to a custom address` (Node and Bun), `an endpoint with its own sender` (4); stand-in walk `a custom address: one lookup, and only that address`, in a production build |
| S1 after a removal | "Your xAI key was removed." and, only when no key is left at any provider, "Tempo's own AI answers again." | test `after a removal…`; both texts in the walk |
| S2 a failure and its field | `aria-invalid` and `aria-describedby` on the field that the words are about. Models keeps its help text. No connection to a named provider, or 20 keys already, belongs to no field | tests `a failure is tied to its field…`, `which field each reason is about`; walk |

**What M3 ran on.** The app's own server: `next build`, then `next start` under Node 24.22.1, in the stand-in walk. The bundled sender by itself: Node 24.22.1 and Bun 1.3.9, in the unit tests. The name service and the wire are stand-ins there: the name gives a public address first and 127.0.0.1 after that, and every lookup and connection is written down. Nothing went to the internet. Hostinger's own copy (`node server.js`) was not run.

**Three things to know**

1. Under Bun, an address with its own port (`https://name:8443`) is refused, because Bun compares the certificate with the name and the port together. Nothing is sent. Under Node, where the app runs, it works, and the test says so.
2. When a name has both kinds of address, the older kind (IPv4) is used. Only that one is tried.
3. `replace` also takes a whole form (`provider`, `label`, `models`, `baseUrl`). With only `{ id, key }` it does what `wave3.md` says.

**Tests that I changed, and why.** In `tempo-ai-keys.test.tsx` the stand-in answered `{}` and the test called that a yes. M1 says no, so it now answers with a choice and an empty text. In `wave-keys.test.tsx` the chat test of a custom address now gives its stand-in as the connection, because chat no longer uses the normal sender there; the list of reasons has one more. In `keys-wave3.sql` the invented rows carry a mark. None removed, skipped or loosened.

### Checks

One at a time or side by side through `heavy`, Bun 1.3.9. `@` is the commit that each ran on; after 2c56dbe only the stand-in network of the walk changed.

| Command | @ | Exit | Result |
|---|---|---:|---|
| `bun run lint`, `bun run typecheck` | 818e1f4 | 0 | |
| `env -u CLAUDECODE bun test` on the 12 test files that reach the changed code | 2c56dbe | 0 | 357 pass, 0 fail |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 2c56dbe | 0 | 10 pass, 0 fail |
| all 62 migrations, `keys-wave3.sql`, then undo, migration and fixture twice, port 55580 | 818e1f4 | 0 | the fixture passed all 3 times. A row from before the undo is still there after it |
| `TEMPO_WALK_AREAS=keys,coach bun scripts/tempo-walk.ts`, TZ not set | 2c56dbe | 0 | every step PASS at 1280 and 390. `playwright-report/tempo-walk-d0OlOZ/` (not committed) |
| `TEMPO_WALK_KEEP_BUILD=1 bun scripts/walk/keys.ts`, production build under Node | 818e1f4 | 0 | 25 PASS, 0 FAIL. `playwright-report/tempo-keys-5a9v9O/` (not committed) |
| `scan:forbidden-tech`, `scan:ram-only-audit`, `scan:design-tokens`, `check:notices` | this commit's files | 0 | |
| `env -u CLAUDECODE bun run test`, the whole command, once | 2c56dbe | 0 | browser suites, then 5585 pass, 3 todo, 0 fail in 455 files |

**What failed on the way.** The stand-in walk failed once: its network knew only xAI's address, so the new step with Kimi and Z.ai had no provider. The steps after it did not run. I added the two addresses, and the whole walk passed. In the unit tests, Bun first ignored a stop during an answer, because it says "closed" too early; the sender now listens until the last word is in. The first database run failed on my own script, which gave its extra row to the fixture's person.

## What there is now

- **The page**, Settings, "AI providers": 14 rows in one plain list, each with our own letter mark and a name. Connected rows are on top and say "Connected"; the others say "Not on yet". A row opens to its form, or to its keys with Test, Replace and Remove.
- **Connect tries first, then saves.** The page sends the unsaved key to `test`, and saves it only when the provider answers. A wrong key is never saved, so "Connected" never stands next to a key that did not work when it was added. `add` and `replace` themselves still test nothing (K2).
- **Replace** works the same way: the old key stays until the new one has answered and is saved.
- **`test`** has two new forms, both at `/api/ai-keys` and both without saving: `{ id, key }` and `{ provider, key, models, baseUrl? }`. New reasons: `limit` (402, 429), `address` (the answer is not from an AI provider), `practice`. A 403 now says "model" and not "wrong key".
- **Practice model.** On a server with `AI_PROVIDER=fake`, Test sends nothing out. A real key gets "the key was not tried", and can be saved.
- **Versions.** `ai_keys.version` is new. `list` gives it; `replace` and `remove` take it if it is sent, and answer `stale` (409). `add` takes an optional `once` id, so a form sent twice makes one key. With `turn` too, a changed form replaces what that same form made, and answers `replaced`. Anything else answers `changed` (409).
- **Custom address.** Also refused now: a dot at the end (`openrouter.ai.`, `localhost.`), `.lan`, `.home.arpa`, more than 300 characters. The name is looked up before every test and before every answer, and refused if any of its addresses is not public. The connection then goes to one of those checked addresses, without a second lookup. Redirects are not followed.

## Providers and their documents

Pages read on 24 December 2026, without an account and without an API call.

| Provider | Base address | Page |
|---|---|---|
| xAI | `https://api.grok.com/v1` | <https://docs.grok.com/developers/model-capabilities/legacy/chat-completions>. `docs.x.ai` sends visitors to this site |
| Kimi | `https://api.moonshot.ai/v1` | <https://platform.kimi.ai/docs/api/chat> |
| MiniMax | `https://api.minimax.io/v1` | <https://platform.minimax.io/docs/api-reference/text-chat-openai> |
| Z.ai | `https://api.z.ai/api/paas/v4` | <https://docs.z.ai/api-reference/llm/chat-completion>. The general address, not the coding plan's own one |
| Meta | `https://api.meta.ai/v1` | <https://dev.meta.ai/docs/api-reference/chat-completions/create-chat-completion> |
| Ollama Cloud | `https://ollama.com/v1` | <https://docs.ollama.com/api/openai-compatibility> and <https://docs.ollama.com/api/authentication> |
| **OpenCode Go: left out** | `https://opencode.ai/inference/go/openai/v1` | <https://opencode.ai/docs/console/harnesses.md> has the address. <https://opencode.ai/docs/console/go.md> says that Go is for coding agents, and wants "typical coding agent traffic", a user agent of its own and a session id in `x-opencode-session`. Tempo's chat is not that and does not send it |

The seven older providers keep their addresses. I did not read their documents again.

**No sign-in button for xAI.** <https://docs.grok.com/build/agents-window/security/oauth-applications> offers its sign-in "to select partners", and leaves model access out of what an app may ask for. I found no page of theirs that lets a hosted app use a person's plan. Their news page about OpenCode answered 403 to me, so I did not read it.

## THE BAR

| Point | Evidence | True |
|---|---|---|
| B1 operations as `wave3.md`, K1 to K5; a key goes to `/api/ai-keys` only | tests `replace` (10), `add`, `connected first, in the shape of the contract, newest key first`, `only /api/ai-keys gets a key from the page`; `keys-wave3.sql`; walk `test and replace`, `whose key answered` | true |
| B2 the page | tests `the page` (4); walk `a right key connects and moves the row to the top`, `remove asks once`; the pictures | true |
| B3 providers from their own documents, no OpenRouter | table above; tests `the list, each at the address from its own documents`, `no OpenRouter, and no sign-in anywhere`, `a custom address`; walk `a custom address stays outside`. OpenCode Go is left out, for the reason above | true |
| B4 no subscription sign-in, no way that does not work | tests `no OpenRouter, and no sign-in anywhere`, `a way that does not work is not shown` | true |
| B5 a key is never shown; sealed; a failed replace keeps the old one; plain reasons | tests `a key never comes back or goes in a log, whatever fails`, `when sealing or saving fails, the old key stays and works`, `the Test button, against a local stand-in provider` (14), `each reason has its own plain words…`; walk `a wrong key says why`, `no key in the server's log` | true |
| B6 a custom address stays off our own network | tests `a custom address` (28): written addresses, ten private ranges behind a public name, a redirect, and a chat answer; `the connection to a custom address` (Node and Bun); stand-in walk `a custom address: one lookup, and only that address` | true |
| B7 whose key, on each chat answer | walk `an answer in chat used the person's key` (stand-in walk): the small line says "your key", and `answered` says `yours`, `xai` | true |
| B8 the agent test account | test `the agent test account gets 404 for the page and both addresses, a person does not`; the base's own tests; `keys-wave3.sql`: the database refuses its key too | true |
| Owner, other account, stale, double tap | tests `another account replaces nothing…`, `an old version is stale…`, `a form sent twice makes one key`, `the owner comes from the session…`; `keys-wave3.sql`; walk `list from Settings, without the other tester's key` | true |

## P and Q (attempt 1)

| | Command | Exit | Result |
|---|---|---:|---|
| P1 | `git merge-base --is-ancestor ebc5e48 HEAD` | 0 | |
| P2, Q6 | `git diff --stat ebc5e48..HEAD`, `git diff --check` | 0 | 13 files and this one, all in the route's list. `package.json`, `bun.lock`, `convex/`, `apps/mobile/` and `.github/` untouched |
| P5 | names only | | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `GITHUB_TOKEN`, `DEEPINFRA_API_KEY`, `BYOK_ENCRYPTION_KEY`: all UNSET |
| Q1 | `bun install --frozen-lockfile` (Bun 1.3.9) | 0 | no changes |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | an earlier run hit my own 115 second limit; run again alone, it passed |
| Q1 | `env -u CLAUDECODE bun test` on `wave-keys`, `tempo-ai-keys`, `tempo-wave3-base` (every test file that imports a changed file) | 0 | 114 pass, 0 fail (attempt 1; the new numbers are under Fix round 1) |
| Q1 | the same with 42 more files that reach the changed code through chat, rooms, capture, jobs or the words | **1** | 659 pass, 1 fail: the known "a corrected retry" in `wave-jobs`. This ran before the later commits, which changed only the page, its style and the walk |
| Q1 | every migration, `keys-wave3.sql`, the undo and the migration twice, all fixtures, on port 55580 | 0 | 60 migrations, 28 fixtures. A row from before the undo is still there after it. Two earlier runs failed: a name clash in my fixture, and a wrong made-up email in my script |
| Q1 | `TEMPO_WALK_AREAS=keys bun scripts/tempo-walk.ts` | 0 | 32 PASS, 0 FAIL. All 7 steps at 1280 and at 390. Pictures: `playwright-report/tempo-walk-hJAWd0/` (not committed) |
| extra | `TEMPO_WALK_KEEP_BUILD=1 bun scripts/walk/keys.ts`, the real sending code against a stand-in on this machine | 0 | 21 PASS, 0 FAIL, at both widths. Pictures: `playwright-report/tempo-keys-8CLqmJ/` (not committed) |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | full suite and separate build | not run | your merge proof runs them. The walk made its own build |
| Q2 | tests in my file: 1 before, 66 now. `tempo-ai-keys.test.tsx` is unchanged | | none removed, skipped or loosened |

**How the walks got there.** The area walk failed twice and then passed. First it looked for a button by the wrong name. Then it found a real fault: after a slow replace the focus was lost, because the button was not drawn yet. In the same run the 390 walk counted a row that the 1280 walk had planted. The stand-in walk failed three times on the same causes and on a focus ring that browsers do not draw after a mouse click. After both had passed, a picture showed that on a phone the reason could be behind the bottom bar. I fixed that and added a check for it to the walk. In the next area run one step of 14 timed out inside the shared request helper (`post` in `tempo-walk.ts:656`), and everything else passed. I sent the calls of my steps through the page instead, and used the one rerun that a timeout gets. The results above are that run, on the code commit named at the top.


## Later: one form, one number

- An open form holds its own number, how often it was sent and whether it was answered (`KeyForm` in `AiKeys.tsx`). Closing it, opening another provider or a finished save ends that form. A late answer may read the list again, and says nothing in the form that is open then.
- A form ends by itself only when a list was read after its save and nothing in it was changed since it was sent. If something was changed, it stays with every word, and the page says what is saved and that the changed form was not sent again. The next save changes that same row, or nothing when the form holds the same as before. The form remembers only that something changed, never what.
- The number changes when a new form opens, and once when the person leaves a conflict with "Save it as a new key". The same button again after a lost answer keeps that number.
- `add` never changes a row's provider: a known number with another provider answers `changed`, and nothing is written (`20261225130100_keys-provider.sql`). In the first table above, "a changed form" means a form of the same provider.
- After the person removes a row whose form is still open, that form says "removed somewhere else" when it is sent, and offers "Save it as a new key". Nothing is written until then.

## Unknowns

- Whether each real provider accepts Tempo's own request (`max_tokens`, 1 token). No real key or call was allowed. Some newer OpenAI models want another field name; the test then says that the key can't use that model, and Chat would fail in the same way.
- xAI calls its chat completions address "deprecated" in favour of its newer one. No end date on that page.
- What xAI's news page about OpenCode says.

## Notes for the lead

1. **OpenCode Go** needs your yes, and a session header in `lib/ai/provider.ts` (not my file).
2. **Whose key, B7.** Chat shows "your key" and is unchanged. Nothing on screen calls `answered` yet: my page has no message ids. It works and is tested. Answers in rooms, jobs and capture are not rows in `messages`, so `answered` cannot speak for them.
3. **When a custom address is refused during a chat**, the person reads "The AI service is not answering right now". It never moves to Tempo's own key. Better words need `plainError` in `provider.ts`.
4. `wave3.md` gives `replace` the input `{ id, key }`. `version` is an extra that may be left out, so the table still holds.
5. The base test wants `aik-form` in the first drawing of the page, before the list has loaded. That mark is now on the whole page part, not on a form.
6. The older shell's key form knows the six new names, and still only says "That didn't work" after a failed test.
7. The practice server cannot show an answer with a person's own key, because the fake model always says it used none. So `scripts/walk/keys.ts` also runs by itself, against the real sending code and a stand-in on this machine.
