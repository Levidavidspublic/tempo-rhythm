# Prototype log (Claude, Tempo Flow)

One line per run. START and END times are Asia/Jerusalem.

- START 2026-12-20 18:28 (Claude scheduled run 1)

## Run 1 — 2026-12-20 (Claude)
Done: P01 status file and env names. P02 AI provider and fake provider. P03 budget guard and usage ledger.
Test it in 3 steps:
1. `bun install --frozen-lockfile` (Bun 1.3.9).
2. `AI_PROVIDER=fake bun test apps/web/lib/ai` → 20 pass.
3. `bun run typecheck && bun run lint && bun run scan:forbidden-tech` → all pass.
Not done yet: P04 onward. No screen changed yet, so nothing to click.
Needs Amit: P18 licence call (OmniAgent is AGPL-3.0, Tempo is MIT; contract says copy OmniAgent's skill files unchanged). Branch name (contract vs schedule). GLM 5.3 Flash model id and price on DeepInfra. Chromium on the VPS fails to launch, so browser tests and C6 screenshots cannot run here.
- END 2026-12-20 18:44 (Claude scheduled run 1)
- START 2026-12-20 19:26 (Claude scheduled run 2)
