# Project decisions

## 2026-12-07 — Dequeue a Tempo PR with revoked review approval

Amit authorizes the Tempo merge gate to remove the exact pull request from the integration merge queue after verifying that its independent review was rejected or revoked on the queued head. This also applies when Factory Batch originally queued that same PR. Missing or stale review evidence, metadata edits, and unrelated PRs do not authorize dequeueing.

The gate checks the live PR identity, head and queue entry before calling GitHub, then verifies the removal receipt and checks for a replacement entry. GitHub accepts only the PR ID for dequeue, so a replacement can race the last preflight read. The gate reports a mismatch and leaves re-enqueueing to the normal merge flow.

## 2026-12-02 12:16 IST — Convex freeze exception (S2 / PR #2070, ticket #2069)

Amit approved, relayed by his Claude orchestrator: "I give the approval for the Convex sections and all of the repos as needed" (explicitly including Tempo rank 4).

Scope: the production lock on the mock paid-upgrade path in `convex/users.ts` and `convex/lib/subscriptionGuards.ts`, plus the web callers (`apps/web/config/appConfig.ts`, `apps/web/components/payments/PaywallModal.tsx`) and their tests. Rule 4 stays in force for everything else until Stage 5.
