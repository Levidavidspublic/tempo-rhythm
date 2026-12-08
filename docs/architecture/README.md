# Architecture maps

Standalone Archify diagrams (v3.0.1). Open the `.html` in a browser (standalone, no install).

Mapped from integration @ d9b852845fda467988b447afbcb10c020285bb62

| File | What it shows |
|---|---|
| `system-architecture.json` / `.html` | Tempo Flow runtime: web (Next.js 16 on Hostinger), mobile (Expo 54), InsForge (email OTP auth, Postgres + RLS, realtime; migrations in `insforge/migrations/`), legacy Convex (default backend flag, read-only until migration Stage 5; test `ceaseless-dog-617`), DeepInfra AI router, Polar checkout, RevenueCat webhook, MCP proxy. Trust boundaries are the InsForge and Convex security groups. |
| `factory-workflow.json` / `.html` | Ticket (`factory-write-tickets`, `factory-promote`) → dispatcher (`factory-dispatch`, gh-aw Copilot, `FACTORY_MODEL_DISPATCH`, routing only) → 3 lanes (`factory-lane-claude`, `factory-lane-cursor`, `factory-lane-codex`) → checks (CI, scope-guard, config-guard, Security) → review gate (`merge-gate` gate 5 CodeRabbit; batch scripts still name Bugbot) → ship (auto-merge into `integration`, Hostinger preview, `insforge-deploy`, `convex-deploy-test`). Live: Amit comments `go` on the Release PR (`release-go`), then `release.yml` verifies Hostinger and the production InsForge ledger. Pause switch and `blocked:amit` after 3 failed fixes are on the failure lane. |

The three build lanes are one node with three source files. A separate box per lane failed the showcase corridor check.

Graph wins over these maps when they disagree.

## Refresh

`.github/workflows/archify.yml` refreshes these files on a push to `integration`: pause-gated, at most once an hour, and the refresh opens a `config` pull request from `config/architecture-refresh`. It does not merge.

Manual run: Actions → Archify → Run workflow. Use `force=true` only when the factory is paused.

`graphify.yml` (pause-gated; `force=true` while paused) and this workflow both run on push to `integration`.

## Finalize receipts

Archify `finalize --quality showcase` (repo evidence on, update check disabled):

- `system-architecture`: exit 0. Gates validate, deliver, check, browser-check: pass. One repair round moved the MCP client off the client-devices border. Advisory: one web/backend crossing and two extra-bend routes. No update notice.
- `factory-workflow`: exit 0. Gates validate, deliver, check, browser-check: pass. No repair needed. Advisory bend/stretch signal on two control-lane routes. No update notice.

Receipt JSON is not committed.
