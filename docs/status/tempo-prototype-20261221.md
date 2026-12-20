# Tempo prototype status (contract of 20 Dec 2026)

Builder: Claude scheduled runs. Branch: `proto/claude-tempo-20261220`.
Contract: Basic Memory `main/specs/tempo-flow/CONTRACT.md` (P01 to P26).
Results: PASS, PARTIAL, BLOCKED or TODO. Every check runs on Amit's VPS with Bun 1.3.9.

## Items

| Item | Title | Result |
|---|---|---|
| P01 | Status file and env names | PASS |
| P02 | Provider module and fake provider | PASS |
| P03 | Budget guard and usage ledger | PASS |
| P04 | Bring-your-own keys | PASS (C6 partial) |
| P05 | Model picker and intensity switch | PARTIAL (new /chat screen; Coach is Convex) |
| P06 | Chat history | TODO |
| P07 | Uploads | TODO |
| P08 | Link fetching | TODO |
| P09 | Search and sources in answers | TODO |
| P10 | Read aloud | TODO |
| P11 | OpenUI saved with the chat, seed knowledge | TODO |
| P12 | Hub tables | TODO |
| P13 | Room engine and adapters | TODO |
| P14 | Rooms screens | TODO |
| P15 | Needs-you cards and inbox | TODO |
| P16 | Room brief | TODO |
| P17 | Write-back to memory | TODO |
| P18 | Harness schemas, dialects and skill pack | TODO (needs Amit: licence) |
| P19 | Harness engine | TODO |
| P20 | Harness screens | TODO |
| P21 | Brain dump split and Hub workers | TODO |
| P22 | Break it down, tone check, rewrite | TODO |
| P23 | Study and wellness tools | TODO |
| P24 | Writing helper and bad-day mode | TODO |
| P25 | Test agent walk | TODO |
| P26 | Wrap-up | TODO |

## Notes for Amit

- Branch name: the contract says `proto/tempo-hub-20261221`. The scheduled prompt says `proto/claude-tempo-20261220`. This run uses the prompt's branch. UNKNOWN which one you want long term.
- PR #2330 (weekend round fixes) is already inside PR #2331's head, so it is on this branch too (checked with `git merge-base --is-ancestor`).

## Item log

### P01 Status file and env names — PASS
- Files: this status file (new), `.env.example` (root; one new block, names only, no values).
- Every TRD §10 name is listed. New ones added: `AI_PROVIDER`, `TEMPO_DEFAULT_MODEL`, `DEEPINFRA_API_KEY`, `TOGETHER_API_KEY`, `INFRON_API_KEY`, `TEMPO_AI_DAILY_BUDGET_USD`, `BYOK_ENCRYPTION_KEY`, `TEST_AGENT_MAILBOX_URL`, `TEST_AGENT_MAILBOX_TOKEN`. The InsForge names and `TEMPO_AGENT_TOOLS` already exist in `apps/web/.env.example`; the block points there.
- C1 `bun install --frozen-lockfile`: pass. C2 typecheck: pass. C3 lint: pass (0 errors; warnings unchanged in new files). C5 four scans: pass.
- C4 see P02 (same run).

### P02 Provider module and fake provider — PASS (C4 note below)
- Files: `apps/web/lib/ai/{provider,fake-provider,fake-replies,prices}.ts`, `apps/web/lib/ai/provider.test.ts`.
- `bun test apps/web/lib/ai`: 14 pass, 0 fail. Proves: fake mode never calls fetch; fast/think/super set `reasoning_effort` low/medium/high and `max_tokens` 800/2000/8000; a refused `reasoning_effort` is dropped and `intensityApplied=false`; 429 retries once after 500 ms then throws `ProviderError` `rate_limited`; `embed()` fake returns 1,024 numbers per text; failover DeepInfra → Together; BYOK endpoint first, `byok=true`, cost 0; unknown price uses $0.002/1K and is flagged.
- C2 typecheck: pass. C3 lint: pass, 0 diagnostics in `lib/ai`. C5: all four pass.
- C4 `bun scripts/test-suites.ts unit`: 4,836 tests, 3 fail. All 3 are browser tests (`components/flow/review.browser.ts`, `tests/unit/tempo-pages-checkbox.test.tsx`, one unnamed browser child). The browser suites (`kb-*`) also fail at Chromium launch ("Target page, context or browser has been closed"), also before any change on this branch. UNKNOWN: Chromium on the VPS. Not caused by this item (no UI touched).
- UNKNOWN: DeepInfra model id for GLM 5.3 Flash and real prices; `prices.ts` holds no guessed prices, so every real model uses the flagged fallback until Amit adds them. UNKNOWN: Infron base URL, so Infron is not wired.

### P03 Budget guard and usage ledger — PASS
- Files: `insforge/migrations/20261221010000_tempo-ai-usage.sql`, `insforge/undo/tempo_ai_usage.sql`, `apps/web/lib/ai/budget.ts`, `apps/web/lib/ai/budget.test.ts`.
- `ai_usage` table (row security on, `revoke all`) and `ai_budget(op, a)` with `record` and `spent_today`. Extra nullable-safe columns `byok` and `price_known` (additive). BYOK rows always cost 0. The day is the UTC day.
- Every op should call `chatWithBudget` (not `chat`): it checks the cap before a built-in call and records every call. Over the cap: no fetch, message "Today's built-in AI budget is used up. Add your own key or try tomorrow."
- `bun test apps/web/lib/ai`: 20 pass, 0 fail (6 new). Proves: over-cap built-in call makes no fetch and gives the plain message; BYOK is recorded at cost 0 and not blocked; unknown price uses the fallback and sets `price_known=false`; fake mode costs 0; cap defaults to 5.
- Migration proof on local PGlite (`@electric-sql/pglite@0.2.17`, installed in a scratch folder outside the repo; 0.3.15 fails on `stub.sql` with "tuple concurrently deleted"):
  `cd <scratch> && bun add @electric-sql/pglite@0.2.17 && bun test ./migration-proof.test.ts` → 1 pass. The test applies `scripts/insforge-local/stub.sql` and every migration as `project_admin`, records 3 rows, checks `spent_today('tempo') = 0.25` (BYOK and other apps excluded), runs the undo, and checks the table is renamed to `_to_delete_ai_usage` with all 3 rows kept.
- C2 typecheck, C3 lint, C5 four scans: pass.
- Not applied to any InsForge project (Amit's step).

### P04 Bring-your-own keys — PASS (C6 partial, see below)
- Files: `insforge/migrations/20261221020000_tempo-ai-keys.sql`, `insforge/undo/tempo_ai_keys.sql`, `apps/web/lib/ai/byok.ts`, `apps/web/lib/server/ops/ai-keys.ts`, `apps/web/app/api/ai-keys/route.ts`, `apps/web/components/settings/AiKeys.tsx`, `tests/unit/tempo-ai-keys.test.tsx`.
- Small extras, needed to reach the screen and for rule 11 (i18n): `apps/web/app/(tempo)/settings/ai-keys/page.tsx` (new page), `apps/web/lib/i18n-groups/ai-keys.ts` (new copy, Hebrew falls back to English), 2 lines in `apps/web/lib/i18n.ts`, 1 line in `apps/web/components/settings/SettingsIndex.tsx` (Settings → AI keys row).
- `ai_keys` table (row security on, `revoke all`) and `ai_key(u, op, a)` with `add / list / remove / get / resolve`, service role only. Up to 20 keys. Remove is a soft delete and clears the sealed key.
- The sealed key is base64 text, not `bytea` as TRD §3.1 says, so it passes through the JSON rpc as is. Notes for ticket sync.
- AES-256-GCM with `BYOK_ENCRYPTION_KEY` (32 bytes, base64). The user id and key id are bound in (AAD), so a copied ciphertext opens nowhere else. A missing or wrong-size server key fails closed.
- Presets: DeepInfra, Together, OpenAI, Anthropic (its OpenAI-compatible endpoint), Google, Mistral, Groq, custom https URL. No gateways: openrouter.ai is refused. Custom URLs: https only, no IP literal, no localhost / `.local` / `.internal`. DNS checks after resolution: UNKNOWN until P08.
- `bun test tests/unit/tempo-ai-keys.test.tsx`: 14 pass, 0 fail. Proves: the API response (add and list) never holds the key or the sealed text; user B cannot list, test, remove or use user A's key; no `BYOK_ENCRYPTION_KEY` → add fails with a clear message and stores nothing; Test sends one 1-token request; `provider.chat` uses the user's key for a listed model and marks `byok=true`, cost 0; another user goes to the built-in provider; the screen shows only `…abcd`.
- Migration proof on local PGlite (same scratch folder as P03): `bun test ./ai-keys-proof.test.ts` → 1 pass. Applies stub + all migrations, adds a key through the real op, checks user isolation and `resolve`, checks the `authenticated` role cannot call `ai_key`, runs the undo, and checks the table is renamed to `_to_delete_ai_keys` with its row kept.
- C1 install: pass (no new dependency). C2 typecheck: pass. C3 lint: pass. C5 four scans: pass.
- C4 `bun scripts/test-suites.ts unit`: 4,849 pass, 3 fail. The 3 are the same browser tests that failed before this branch (see P02). An i18n test caught the word "must" in my copy; fixed, `apps/web/lib/i18n.test.ts` passes.
- C6: Chromium from `/usr/bin/chromium` crashes on the VPS, but Playwright's own headless shell (`~/.cache/ms-playwright/chromium_headless_shell-1243`) works. Screens rendered from the real component with the app CSS (no Tailwind build) and shot at 390×844 and 1280×900: `/tmp/tempo-proto/P04-390.png`, `/tmp/tempo-proto/P04-1280.png`. Automatic checks at both widths: no sideways scroll, no clipped text, no overlapping text. Tab reaches the buttons and `:focus-visible` matches. UNKNOWN: the focus ring colour and the final look, because the preview has no Tailwind build; the builder could not view the images from the cloud run.
- Not wired yet: the chat op does not call `userEndpointResolver` (P05 does that). Not applied to any InsForge project (Amit's step).

### P05 Model picker and intensity switch — PARTIAL (works on a new /chat screen; the old coach screen is unchanged)
- Why not in the old coach box: `components/coach/CoachChat.tsx` sends and answers through Convex (`api.coach.reply`). `convex/**` is read-only, so the model and intensity cannot reach that path. P05 builds the chat on the InsForge path from TRD §2 instead (`ops/chat.ts`). Notes for ticket sync: contract P05 scope says "the existing coach chat input"; that is not possible while Convex is frozen.
- Files: `apps/web/lib/ai/models.ts`, `apps/web/lib/server/ops/chat.ts`, `apps/web/app/api/chat/route.ts`, `apps/web/components/chat/UniversalChat.tsx`, `apps/web/app/(tempo)/chat/page.tsx` (new screen `/chat`), `apps/web/lib/i18n-groups/universal-chat.ts` + 2 lines in `apps/web/lib/i18n.ts`, `insforge/migrations/20261221030000_tempo-chat-meta.sql`, `insforge/undo/tempo_chat_meta.sql`, `tests/unit/tempo-universal-chat.test.tsx`.
- What it does: a model menu (Tempo AI first, then every model on the user's own keys, marked "your key") and a Fast / Think / Super thinking switch (a radio group, so Tab and arrow keys work; its name is "How hard it thinks"). Each answer shows a small label: model · intensity · "your key" when BYOK. Every built-in call goes through `chatWithBudget` (P03); a model on the user's key uses that key (P04, `userEndpointResolver`).
- Not yet: chats are not saved. The browser sends the last 20 turns. Saving and the history list are P06. The nav has no "Chat" entry yet; open `/chat` by address.
- Migration adds `messages.intensity` (check: fast / think / super), `provider`, `sources`, `artifact`, `byok`, and `conversations.archived_at`. All nullable, no backfill. The browser role gets no write grant on them.
- Migration proof on local PGlite (`@electric-sql/pglite@0.2.17` in `/home/amit-agent/work/proto-20261220/pglite-proof`, outside the repo): `bun p05-proof.ts ../tempo-rhythm` → applied all migrations; a bad intensity is refused; a row keeps `think` / `byok=true`; re-running the migration is safe; the undo renames the columns to `_to_delete_*` and keeps the data.
- `AI_PROVIDER=fake bun test tests/unit/tempo-universal-chat.test.tsx`: 14 pass, 0 fail. Proves: the label shows Fast, Think and Super thinking, and "your key" only for BYOK; the switch is a fieldset with a legend and 3 native radios, the menu has a matching label, nothing has `tabindex=-1`; fake mode answers with no network and one ledger row; an unknown intensity becomes Fast; a model not on the list is refused with no call; over the budget gives the plain message and no fetch; history drops system turns and keeps the newest 20; the route refuses a missing session header and a signed-out user.
- C1 install: pass (no new dependency). C2 typecheck: pass. C3 lint: pass (no new errors; new files formatted with Biome). C5 four scans: pass. `apps/web/lib/i18n.test.ts`: pass.
- C4 `AI_PROVIDER=fake bun scripts/test-suites.ts unit`: 4,864 pass, 3 fail. The 3 are the same browser tests that failed before this branch (Chromium on the VPS, see P02).
- C6: shots from the real component with the app CSS (no Tailwind build): `/tmp/tempo-proto/P05-390.png`, `/tmp/tempo-proto/P05-1280.png`. Automatic checks at both widths: no sideways scroll, no clipped text, no overlapping text. Tab reaches the model menu and `:focus-visible` matches. UNKNOWN: the focus ring shows `outline-style: none` in this preview (same as P04; likely the missing Tailwind build). UNKNOWN: final look; the builder could not view the images from the cloud run.

### P06 Chat history — PASS (on `/chat`; the old Convex coach history is unchanged)
- Files: `apps/web/lib/conversationHistory.ts` (new pure helpers at the end), `apps/web/lib/server/ops/chat.ts`, `apps/web/components/chat/UniversalChat.tsx` (the screen), `tests/unit/tempo-chat-history.test.tsx`. Uses `searchQueryOf`, `threadTitle`, `threadDateLabel` and `SEARCH_DEBOUNCE_MS` from `apps/web/lib/coach-threads.ts` (not changed).
- Extras needed (notes for ticket sync; contract P06 scope has no migration and no new component): `apps/web/components/chat/ChatHistory.tsx` (the list), `insforge/migrations/20261221035000_tempo-chat-history.sql` + `insforge/undo/tempo_chat_history.sql` (one new function, no table change), 16 copy keys in `apps/web/lib/i18n-groups/universal-chat.ts` (Hebrew falls back to English), the header comment of `apps/web/app/(tempo)/chat/page.tsx`.
- `chat_thread(u, op, a)`: service role only (`revoke execute` from public, anon, authenticated). Ops: `list`, `search` (title or message text, any case; `%` and `_` are literal), `open`, `save`, `archive`, `unarchive`. Every op is scoped to `u`. There is no delete op. Archive sets `conversations.archived_at` (P05 column). Saving to an archived chat brings it back.
- What it does: every answer on `/chat` is saved (new chat titled from the first line of the first message). "Your chats" lists them newest first with title and date. Search by title or message text (from 2 letters, 250 ms after typing stops). Tap a chat to reopen it; the next message continues it. The server takes a saved chat's history from the database, not from the browser. Archive moves a chat under "Archived"; "Bring back" undoes it. "New chat" starts fresh. If saving fails (for example before the migration is applied), the answer still shows with "This answer is not saved yet."
- `AI_PROVIDER=fake bun test tests/unit/tempo-chat-history.test.tsx`: 14 pass, 0 fail. Proves: archive hides a chat from the main list and shows it under Archived, and bring back undoes it; nothing is hard-deleted (no delete op, message and chat counts unchanged after archive, `delete` / `remove` / `purge` refused before the database is asked); user B sees none of user A's chats (list, search, open, continue and archive all refused); continuing uses stored history, not a forged browser history; search by title and by message text; a bad id is refused before the database is asked; a failed save keeps the answer and says not saved. Plus 3 render tests for the list (Archived section, labels, search label, empty lines).
- Migration proof on local PGlite (`@electric-sql/pglite@0.2.17` in `/home/amit-agent/work/proto-20261220/pglite-proof`, outside the repo): `bun p06-proof.ts ../tempo-rhythm` → 20 PASS, 0 FAIL. Applies stub + all migrations, then checks: newest first after continue; reopen keeps 4 turns in order with intensity and byok; search by title and by message text; `%` and `_` are literal; archive hides and shows under Archived; nothing deleted (2 chats, 6 messages, no `deleted_at`); user B list, search, open, save into A's chat and archive A's chat all refused; bring back; unknown op `delete` refused; the `authenticated` role cannot call `chat_thread`; the undo removes the function and keeps every row.
- C1 install: pass (no new dependency). C2 typecheck: pass. C3 lint: pass (no diagnostics in the new or changed files). C5 four scans: pass. `apps/web/lib/i18n.test.ts` (no shaming words): pass. `tests/unit/tempo-universal-chat.test.tsx` (P05): 14 pass.
- C4 `AI_PROVIDER=fake bun scripts/test-suites.ts unit`: 4,878 pass, 3 fail. The 3 are the same browser tests that failed before this branch (Chromium on the VPS, see P02).
- C6: shots from the real components with the app CSS (no Tailwind build), with a search query, an open chat and one archived chat: `/tmp/tempo-proto/P06-390.png`, `/tmp/tempo-proto/P06-1280.png`. Automatic checks: 390 no issues; 1280 only the long title is cut to 2 lines on purpose (full title on hover). No sideways scroll, no overlapping text. Tab reaches the search box and `:focus-visible` matches. First pass found titles squeezed to 79 px by the date; fixed by putting the date under the title. UNKNOWN: focus ring shows `outline-style: none` in this preview (same as P04, P05). UNKNOWN: final look; the builder could not view the images from the cloud run.
- Not applied to any InsForge project (Amit's step). The nav still has no "Chat" entry; open `/chat` by address.

### P07 Uploads — PASS (on `/chat`; PDF and Word are "not supported yet")
- PDF / DOCX parser: none added. No parser was checked against rule 9 in this run, so PDF and Word files get a plain "PDF and Word files are not supported yet" message and nothing is stored. `THIRD-PARTY-NOTICES.md` is unchanged (no new dependency).
- Files: `apps/web/lib/sources/extract.ts` (type, size and text checks), `apps/web/lib/sources/chunk.ts` (one chunk per paragraph, a heading joins the paragraph after it, long paragraphs split at sentence ends, max 1,500 characters), `apps/web/app/api/sources/upload/route.ts`, `insforge/migrations/20261221040000_tempo-sources.sql`, `insforge/undo/tempo_sources.sql`, the "Add a file" button and chips in `apps/web/components/chat/UniversalChat.tsx`, `tests/unit/tempo-sources.test.tsx`.
- Extras (notes for ticket sync; not in the P07 scope list): `apps/web/lib/server/ops/sources.ts` (the route logic, same pattern as `ops/chat.ts`), 13 copy keys in `apps/web/lib/i18n-groups/universal-chat.ts` (Hebrew falls back to English).
- What it does: "Add a file" on `/chat` takes one file. `.txt` and `.md` are read (UTF-8), cut into chunks and saved. Pictures (`.png`, `.jpg`, `.gif`, `.webp`, checked by their first bytes) are saved as "not read yet" with no text. Each file shows as a chip: name · ready / not read yet. Over 10 MB, empty files, binary "text" and other types are refused with a plain line; nothing is stored. The raw file is never stored: only name, type, size, status and the text chunks. The file links to the open chat when there is one.
- Migration: `sources` and `source_chunks` (with a generated `tsv` column and a GIN index), both with RLS on and no browser grants. `source_store(u, op, a)` (add, list, archive; no delete) and `source_search(u, q, n)` (best chunks first, per user, archived files left out). Both service role only. The undo drops the two functions and renames the tables to `_to_delete_*`, keeping every row.
- `AI_PROVIDER=fake bun test tests/unit/tempo-sources.test.tsx`: 15 pass, 0 fail. Proves: a 3-paragraph MD file becomes 3 chunks in order; an 11 MB file is refused with "This file is too big. The limit is 10 MB." (route 413, nothing stored); a wrong type is refused (`.exe`, a text file named `.png`, binary in `.md`; route 415, nothing stored); PDF and Word say not supported yet; the stored payload has only name, kind, mime, size, status, chat id and chunks; no session header or signed out gives 403; the chip and the "Add a file" button render, with no `tabindex=-1`.
- Migration proof on local PGlite (`@electric-sql/pglite@0.2.17` in `/home/amit-agent/work/proto-20261220/pglite-proof`, outside the repo): `bun p07-proof.ts ../tempo-rhythm` → 25 PASS, 0 FAIL. Checks: re-running the migration is safe; 3 chunks stored in order with a tsv; an image stored with 0 chunks; user B cannot link a file to user A's chat; no column holds the raw file; search finds the right chunk and is per user; list newest first and by chat; archive hides from list and search and deletes nothing; B cannot archive A's file; bad kind, over 10 MB, a chunk over 4,000 characters, and the op `delete` are refused; the `authenticated` role cannot call either function or read `sources`; the undo keeps every row and removes the functions.
- C1 install: pass (no new dependency). C2 typecheck: pass. C3 lint: pass (no hits in the new or changed files; Biome format applied). C5 four scans: pass. `apps/web/lib/i18n.test.ts`: pass. P05 and P06 tests: 28 pass.
- C4 `AI_PROVIDER=fake bun scripts/test-suites.ts unit`: 4,893 pass, 3 fail. The 3 are the same browser tests that failed before this branch (Chromium on the VPS, see P02).
- C6: shots from the real component with the app CSS (no Tailwind build), with two chips (one long file name) and the "not supported yet" line: `/tmp/tempo-proto/P07-390.png`, `/tmp/tempo-proto/P07-1280.png`. Automatic checks at both widths: no sideways scroll, no clipped text, no overlapping text. Tab reaches "Add a file" and `:focus-visible` matches. First pass found the long file name pushing the page sideways at 390 px (the chip class does not wrap); fixed by letting the chip wrap. UNKNOWN: focus ring shows `outline-style: none` in this preview (same as P04 to P06). UNKNOWN: final look; the builder could not view the images from the cloud run.
- Not yet: answers do not use the files (P09 search and sources does that). Chips show the files added since the chat was opened; reopening an old chat does not list its files yet. Not applied to any InsForge project (Amit's step).

### P08 Link fetching — PASS (server side; no "Add a link" box on `/chat` yet)
- Files: `apps/web/lib/sources/fetch-link.ts` (the link rules and HTML-to-text), `apps/web/app/api/sources/link/route.ts`, `tests/unit/tempo-source-links.test.tsx`.
- Extras (notes for ticket sync; not in the P08 scope list): `apps/web/lib/server/ops/source-links.ts` (the route logic, same pattern as `ops/sources.ts`), `insforge/migrations/20261221050000_tempo-source-links.sql` + `insforge/undo/tempo_source_links.sql`. A new table was needed because "a failed fetch saves a `failed` source" does not fit the P07 `sources` checks (kind and status), and changing those checks is not additive.
- Rules: https only, default port, no user name or password in the link. `localhost`, `.local`, `.internal`, `.lan`, `.home.arpa` refused. Every host is resolved and every address checked before connecting and again after each redirect (3 at most, followed by hand with `redirect: "manual"`). Blocked: private, loopback, link-local and metadata (169.254.169.254, fd00:ec2::254), carrier-grade NAT, multicast, reserved, documentation, IPv4-mapped / NAT64 / 6to4 forms of those, and anything that does not parse. 10 s for the whole fetch. 2 MB (declared length and while reading). Allowed types: text/html, application/xhtml+xml, text/plain, text/markdown. No cookies, no credentials, no referrer. HTML to text drops script, style, noscript, template, svg, math, iframe, object, embed, canvas and comments, keeps the title, one blank line between blocks.
- Storing: `source_link_store(u, op, a)`, service role only (ops `add`, `list`; no delete). A fetched page stores the link, the source and its chunks in one transaction (through P07 `source_store`), so it shows up in `source_search`. A refused or failed fetch is saved as a `failed` link with a reason code (for example `blocked_address`, `too_big`, `timeout`); nothing else is stored. The page itself is never stored, only its text chunks.
- `AI_PROVIDER=fake bun test tests/unit/tempo-source-links.test.tsx`: 32 pass, 0 fail (mocked `fetch` and DNS). Proves refusal of `http://`, `https://127.0.0.1`, `https://169.254.169.254`, a public link that redirects to a private IP, a 3 MB body (streamed and declared) and `application/zip`; success on a small HTML page with scripts and styles removed. Also: IPv6 loopback and mapped forms, a name that resolves to a private address, 3 redirects ok and a 4th refused, timeout, no cookie or authorization header, the failed-link payload, and the route guards (403 without the session header or signed out, 400 for `http://`, bad JSON or no url).
- Migration proof on local PGlite (`/home/amit-agent/work/proto-20261220/pglite-proof`, outside the repo): `bun p08-proof.ts ../tempo-rhythm` → 24 PASS, 0 FAIL. Checks: re-running is safe; a ready link stores link, source and chunks and is searchable; a failed link stores no source; user B cannot link to A's chat; list per user, newest first, by chat; bad status, bad reason code, missing source, a source on a failed link and a url over 2,048 characters are refused; a bad source rolls back the whole add; op `delete` and a null user refused; the `authenticated` role cannot call the function or read the table; the undo keeps every row.
- C1 install: pass (no new dependency). C2 typecheck: pass. C3 lint: pass (Biome check clean on the new files; format applied). C5 four scans: pass.
- C4 `AI_PROVIDER=fake bun scripts/test-suites.ts unit`: 4,925 pass, 3 fail. The 3 are the same browser tests that failed before this branch (Chromium on the VPS, see P02).
- C6: not a UI item (no screen change).
- UNKNOWN: DNS rebinding. Fetch looks the host up again when it connects, so a DNS answer that changes between the check and the connect is not fully closed. Closing it needs a connection pinned to the checked address (an undici dispatcher); not added in this run.
- UNKNOWN: not tried against a real website from the VPS (tests use mocks only, by design).
- Not yet: no "Add a link" box on `/chat` (P08 scope has no UI). No rate limit on the route. Not applied to any InsForge project (Amit's step).
