# Tempo prototype status (contract of 20 Dec 2026)

Builder: Claude scheduled runs. Branch: `proto/claude-tempo-20261220`.
Contract: Basic Memory `main/specs/tempo-flow/CONTRACT.md` (P01 to P26).
Results: PASS, PARTIAL, BLOCKED or TODO. Every check runs on Amit's VPS with Bun 1.3.9.

## Items

| Item | Title | Result |
|---|---|---|
| P01 | Status file and env names | see below |
| P02 | Provider module and fake provider | see below |
| P03 | Budget guard and usage ledger | TODO |
| P04 | Bring-your-own keys | TODO |
| P05 | Model picker and intensity switch | TODO |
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
| P18 | Harness schemas, dialects and skill pack | TODO |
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
