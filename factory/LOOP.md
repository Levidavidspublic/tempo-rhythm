# Factory loop — one CodeRabbit review per loop (batch loop)
<!-- Approved by Amit 2026-10-06 10:26 IDT. Goal: CodeRabbit reviews the ONE batch PR per loop, not once per PR. -->
> **2026-12-16 (Amit):** CodeRabbit now reviews only the integration→release PR (`docs/RELEASE.md`). The batch PR merges on CI; steps 4–5 are off. Never post `@coderabbitai review` or `full review` on a ticket or batch PR.

## The loop
| Step | What | Who / tool | Review |
|---|---|---|---|
| 0 | **Ticket 0** (`type: data`, label `ticket:data`): the Convex architecture for EVERY component in the loop: schema tables, indexes, queries / mutations / actions, regenerated `convex/_generated/`. | Claude lane | CI only |
| 0b | Ticket 0 lands on `integration` through the merge queue (deploys to TEST `ceaseless-dog-617` via convex-deploy-test). Component tickets start only after this. | merge queue | — |
| 1 | **8–14 component tickets**, 3–5 per lane (each lane 2–5; 8 can't give every lane 3). Routing at dispatch: `scripts/factory/lane-limits.mjs` (usage limits `FACTORY_*_AT_LIMIT`, order `FACTORY_AGENT_PREFERENCE`, default claude,codex,cursor; `docs/factory/AGENT-LIMITS.md`): build tickets → **Claude/Codex**, browser tests → **Codex** (Playwright), Cursor last; all at limit → Freebuff, then OpenCode (manual, `needs:manual-run`). Components never touch `convex/`. | lanes | CI only (lint, typecheck, unit, Playwright). PRs open as **draft**. No `@coderabbitai review`. |
| 2 | When the loop's component PRs are CI-green: `factory-batch` **build** creates `batch/<loop-id>` from `integration`, retargets each PR to it and merges its head (merges API). GitHub shows each component PR as **merged into `batch/<loop-id>`** (history kept; no "closed unmerged" noise). | `scripts/factory/batch-loop.mjs build` | — |
| 3 | **open**: ONE PR `batch/<loop-id>` → `integration`, labels `batch` + `factory`, body = `Closes #N` for every ticket (they close when the batch lands). | `… open` (user token) | — |
| 4 | **review**: off since 2026-12-16. `… review` only logs that it is skipped; it posts no `@coderabbitai review`. | `… review` | none (CodeRabbit reviews the release PR only) |
| 5 | CI failures → fixed **on the batch branch** (`factory-lane-claude` `target_branch=batch/<loop-id>`, or a person). **Max 3 rounds** (`review-fix:1..3`), then `blocked:amit`. No CodeRabbit round. | lane | none |
| 6 | The 5 required checks green → **enqueue**. A CodeRabbit review on a batch PR is not allowed; if someone asked for one by hand anyway, enqueue waits until it has finished and holds while its findings are unresolved → (GraphQL `enqueuePullRequest`, squash). | `… enqueue` | — |
| 7 | **finalize** (automatic when the batch PR merges): comment "landed via #B" + label `merged-via-batch` on each component PR; tickets → `status:done`. | factory-batch (`pull_request: closed`) | — |

Conflicts while building: the PR goes back to `integration`, label `batch:conflict`, and rolls to the next loop.

## Why component PRs are drafts
Component PRs target `batch/<loop-id>` and stay draft, so no review bot runs on them; `build` merges drafts directly.
Since 2026-12-16 CodeRabbit reviews only PRs into `release` (`docs/RELEASE.md`). Neither component PRs nor the batch PR
get a CodeRabbit review: the batch PR merges on CI.

## CodeRabbit settings (docs: https://docs.coderabbit.ai)
- Active: `.coderabbit.yaml` has automatic reviews off; CodeRabbit reviews PRs labelled `release-review`, which
  `release-pr-label.yml` adds to every PR into `release`. Nobody requests a review on a ticket, component or batch PR.
- `batch-loop.mjs review` only logs a skip. `enqueue` needs the 5 required checks green; it also waits while a review
  that someone asked for by hand on the head commit is unfinished, and holds while its findings are unresolved.
- History (before 2026-12-16, not active): the batch PR got the ONE CodeRabbit review per loop, with a review gate
  (merge-gate #1315: clean = no `CHANGES_REQUESTED` on the head; rate limit or 30 min timeout → Opus fallback, skipped
  while `MERGE_GATE_ENABLED` is unset) and the `factory-review-fix` loop (max 3 rounds, `review-fix:1..3`, then
  `blocked:amit`). Do not wait for that gate or that fallback on a batch PR now.

## Guards
- **scope-guard rule h**: a component PR that changes `convex/**` fails unless it has the `convex-arch` label added by
  Division6066. **Rule i**: a batch PR may link many tickets; files must sit inside the union of their scopes; no
  `convex/` (unless `convex-arch`), no shared hot files.
- config-guard unchanged. Branch protection unchanged: `integration` = PR + 5 required checks + merge queue (0 approvals);
  `batch/*` has no rules (merges into it need no review).

## Quiet hours (Amit 2026-10-06)
**22:00-09:00 Asia/Jerusalem nothing NEW starts**: no tickets, no `status:ready` promotion, no lane dispatch, no new
batch loop (`build`/`run` won't create a new `batch/<loop>`), no scheduled builder, no new cloud agent. Work in flight
finishes: lane fix runs (`fix_note`), batch open/review/status/enqueue/finalize, the merge queue. Required checks and
`convex-deploy-test` are never gated. Monitoring (nightly E2E, weekly report) runs outside 20:00-09:00.
Vars `FACTORY_QUIET_START`=22 / `FACTORY_QUIET_END`=9; override `FACTORY_QUIET_HOURS=off`. Details and the workflow
table: `docs/factory/QUIET-HOURS.md`. Script: `scripts/factory/quiet-hours.mjs`.

## Tokens (R15)
`build` / `open` / `review` / `enqueue` need a **user** token (Division6066): PRs opened with GITHUB_TOKEN start no CI, and
the batch PR needs a human author (Division6066). In Actions that is secret `FACTORY_BATCH_TOKEN` (not set → PARKED); otherwise run
`GH_TOKEN=… GITHUB_REPOSITORY=Levidavidspublic/tempo-rhythm node scripts/factory/batch-loop.mjs run --loop <id>`.

## Known limit — Codex can't push from a PR-comment task
Codex cloud tasks started by `@codex` on a PR run in a sandbox without GitHub write access: on #670 Codex fixed the findings
but could not push. Codex now has Playwright and gets `browser_test: true` tickets first (lane-limits.mjs); if a PR-comment
fix task still can't push, the fix needs its environment to allow it (Codex → Environments → tempo-rhythm: allow internet/GitHub access and "push to branch", or let
Codex open its own PR from the Codex web app). Fallback: a person/Claude applies Codex's diff on the branch.
