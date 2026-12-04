# Factory gates

Every per-PR gate for `tempo-rhythm`. Each row lists what the gate checks, its pass rule, and the
job that runs it. The five required checks are wired into the `factory-integration` ruleset on
`integration`. The Google-style gates (`google-style`, `format-naming`) were removed on 2026-12-02 (Amit: stale rules): both workflows are disabled in Actions and merge-gate no longer waits for `google-style`. The Jev judge and process-check gates were removed on 2026-11-25 (Amit: "we're getting rid of the JEV checks in general. Was a mistake of mine."). Those files now live in `_to_delete/jev-judge/`.

## Required checks (ruleset `factory-integration`)

| Gate | Checks | Pass rule | Job |
| --- | --- | --- | --- |
| `ci` | Typecheck, lint (Biome), unit + browser tests, forbidden-tech / RAM-only / design-token scans, third-party notices, Playwright e2e, and build | every sub-job succeeds; the `ci` job fails if any need fails | `.github/workflows/ci.yml` → `ci` |
| `e2e-preview` | Playwright against the PR's Vercel preview | smoke spec passes (or passes with a note when no preview is configured) | `.github/workflows/e2e-preview.yml` → `e2e-preview` |
| `secret-scan` | Gitleaks + TruffleHog on the PR's commits, plus a canary self-test | no detected credential; the `secret-scan` job fails if any scanner fails | `.github/workflows/security.yml` → `secret-scan` |
| `config-guard` | Guarded files (`.github/**`, `scripts/factory/**`, `.cursor/**`, `AGENTS.md`, files that decide what a check checks) | only in a PR labelled `config`, opened by Division6066, that links no ticket | `.github/workflows/config-guard.yml` → `config-guard` |
| `scope-guard` | every changed file sits inside the ticket's `scope:` front-matter; component tickets never touch the data folders or shared hot files | no file outside the ticket's scope (batch/promotion PRs have their own rules) | `.github/workflows/scope-guard.yml` → `scope-guard` |

## Google-style gates (removed 2026-12-02)

Removed by Amit (2 Dec 2026): Google formatting rules are stale. The former advisory workflows
`.github/workflows/google-style.yml` (gts / pyink / shellcheck on changed files, merge-gate "gate 3")
and `.github/workflows/format-naming.yml` (Biome format + Google naming, with
`.github/scripts/google-naming.json`) are disabled in Actions (disabled, not deleted). merge-gate
"2 checks" no longer waits for `google-style`. Biome formatting and lint still run in `ci`.
Moving the files into `_to_delete/google-style/` needs a token with the `workflow` scope (open).

## Jev and process-check (removed 2026-11-25)

Removed by Amit: "we're getting rid of the JEV checks in general. Was a mistake of mine." The former workflow `.github/workflows/jev-judge.yml` (jobs `process-check` and `jev-judge`) and the already-disabled `4 jev judge` job in `merge-gate.yml` are gone. The workflow and scripts were moved to `_to_delete/jev-judge/` (never deleted). Do not restore them. Do not use OpenRouter for anything else.
