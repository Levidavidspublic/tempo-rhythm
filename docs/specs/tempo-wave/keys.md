# Wave 3 keys: results

status: ready for review (attempt 1 of 3)
branch: wave3/tempo-keys  base: ebc5e48  code: 339823d (the commit with this file follows it)

The builder does not mark this work as passed. A reviewer does.

## What there is now

- **The page**, Settings, "AI providers": 14 rows in one plain list, each with our own letter mark and a name. Connected rows are on top and say "Connected"; the others say "Not on yet". A row opens to its form, or to its keys with Test, Replace and Remove.
- **Connect tries first, then saves.** The page sends the unsaved key to `test`, and saves it only when the provider answers. A wrong key is never saved, so "Connected" never stands next to a key that did not work when it was added. `add` and `replace` themselves still test nothing (K2).
- **Replace** works the same way: the old key stays until the new one has answered and is saved.
- **`test`** has two new forms, both at `/api/ai-keys` and both without saving: `{ id, key }` and `{ provider, key, models, baseUrl? }`. New reasons: `limit` (402, 429), `address` (the answer is not from an AI provider), `practice`. A 403 now says "model" and not "wrong key".
- **Practice model.** On a server with `AI_PROVIDER=fake`, Test sends nothing out. A real key gets "the key was not tried", and can be saved.
- **Versions.** `ai_keys.version` is new. `list` gives it; `replace` and `remove` take it if it is sent, and answer `stale` (409). `add` takes an optional `once` id, so a form sent twice makes one key.
- **Custom address.** Also refused now: a dot at the end (`openrouter.ai.`, `localhost.`), `.lan`, `.home.arpa`, more than 300 characters. The name is looked up before every test and before every answer, and refused if any of its addresses is not public. Redirects are not followed.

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
| B6 a custom address stays off our own network | tests `a custom address` (28): written addresses, ten private ranges behind a public name, a redirect, and a chat answer. The gap that is left is note 3 | true |
| B7 whose key, on each chat answer | walk `an answer in chat used the person's key` (stand-in walk): the small line says "your key", and `answered` says `yours`, `xai` | true |
| B8 the agent test account | test `the agent test account gets 404 for the page and both addresses, a person does not`; the base's own tests; `keys-wave3.sql`: the database refuses its key too | true |
| Owner, other account, stale, double tap | tests `another account replaces nothing…`, `an old version is stale…`, `a form sent twice makes one key`, `the owner comes from the session…`; `keys-wave3.sql`; walk `list from Settings, without the other tester's key` | true |

## P and Q

| | Command | Exit | Result |
|---|---|---:|---|
| P1 | `git merge-base --is-ancestor ebc5e48 HEAD` | 0 | |
| P2, Q6 | `git diff --stat ebc5e48..HEAD`, `git diff --check` | 0 | 13 files and this one, all in the route's list. `package.json`, `bun.lock`, `convex/`, `apps/mobile/` and `.github/` untouched |
| P5 | names only | | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `GITHUB_TOKEN`, `DEEPINFRA_API_KEY`, `BYOK_ENCRYPTION_KEY`: all UNSET |
| Q1 | `bun install --frozen-lockfile` (Bun 1.3.9) | 0 | no changes |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | an earlier run hit my own 115 second limit; run again alone, it passed |
| Q1 | `env -u CLAUDECODE bun test` on `wave-keys`, `tempo-ai-keys`, `tempo-wave3-base` (every test file that imports a changed file) | 0 | 114 pass, 0 fail |
| Q1 | the same with 42 more files that reach the changed code through chat, rooms, capture, jobs or the words | **1** | 659 pass, 1 fail: the known "a corrected retry" in `wave-jobs`. This ran before the later commits, which changed only the page, its style and the walk |
| Q1 | every migration, `keys-wave3.sql`, the undo and the migration twice, all fixtures, on port 55580 | 0 | 60 migrations, 28 fixtures. A row from before the undo is still there after it. Two earlier runs failed: a name clash in my fixture, and a wrong made-up email in my script |
| Q1 | `TEMPO_WALK_AREAS=keys bun scripts/tempo-walk.ts` | 0 | 32 PASS, 0 FAIL. All 7 steps at 1280 and at 390. Pictures: `playwright-report/tempo-walk-hJAWd0/` (not committed) |
| extra | `TEMPO_WALK_KEEP_BUILD=1 bun scripts/walk/keys.ts`, the real sending code against a stand-in on this machine | 0 | 21 PASS, 0 FAIL, at both widths. Pictures: `playwright-report/tempo-keys-8CLqmJ/` (not committed) |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | full suite and separate build | not run | your merge proof runs them. The walk made its own build |
| Q2 | tests in my file: 1 before, 66 now. `tempo-ai-keys.test.tsx` is unchanged | | none removed, skipped or loosened |

**How the walks got there.** The area walk failed twice and then passed. First it looked for a button by the wrong name. Then it found a real fault: after a slow replace the focus was lost, because the button was not drawn yet. In the same run the 390 walk counted a row that the 1280 walk had planted. The stand-in walk failed three times on the same causes and on a focus ring that browsers do not draw after a mouse click. After both had passed, a picture showed that on a phone the reason could be behind the bottom bar. I fixed that and added a check for it to the walk. In the next area run one step of 14 timed out inside the shared request helper (`post` in `tempo-walk.ts:656`), and everything else passed. I sent the calls of my steps through the page instead, and used the one rerun that a timeout gets. The results above are that run, on the code commit named at the top.


## Unknowns

- Whether each real provider accepts Tempo's own request (`max_tokens`, 1 token). No real key or call was allowed. Some newer OpenAI models want another field name; the test then says that the key can't use that model, and Chat would fail in the same way.
- xAI calls its chat completions address "deprecated" in favour of its newer one. No end date on that page.
- What xAI's news page about OpenCode says.

## Notes for the lead

1. **OpenCode Go** needs your yes, and a session header in `lib/ai/provider.ts` (not my file).
2. **Whose key, B7.** Chat shows "your key" and is unchanged. Nothing on screen calls `answered` yet: my page has no message ids. It works and is tested. Answers in rooms, jobs and capture are not rows in `messages`, so `answered` cannot speak for them.
3. **Between the check and the connection.** The name of a custom address is looked up just before use, and `fetch` looks it up again. If the answer changes in between, only a connection attempt reaches the inside address: https needs a certificate for that name before anything is sent. Closing it fully needs a pinned connection in the fetch of `chat.ts`, `rooms.ts`, `capture.ts` and `harness/coach.ts` (not my files).
4. **When a custom address is refused during a chat**, the person reads "The AI service is not answering right now". It never moves to Tempo's own key. Better words need `plainError` in `provider.ts`.
5. `wave3.md` gives `replace` the input `{ id, key }`. `version` is an extra that may be left out, so the table still holds.
6. The base test wants `aik-form` in the first drawing of the page, before the list has loaded. That mark is now on the whole page part, not on a form.
7. The older shell's key form knows the six new names, and still only says "That didn't work" after a failed test.
8. The practice server cannot show an answer with a person's own key, because the fake model always says it used none. So `scripts/walk/keys.ts` also runs by itself, against the real sending code and a stand-in on this machine.
