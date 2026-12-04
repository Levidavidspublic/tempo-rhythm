# Project decisions

## 2026-12-02 12:16 IST — Convex freeze exception (S2 / PR #2070, ticket #2069)

Amit approved, relayed by his Claude orchestrator: "I give the approval for the Convex sections and all of the repos as needed" (explicitly including Tempo rank 4).

Scope: the production lock on the mock paid-upgrade path in `convex/users.ts` and `convex/lib/subscriptionGuards.ts`, plus the web callers (`apps/web/config/appConfig.ts`, `apps/web/components/payments/PaywallModal.tsx`) and their tests. Rule 4 stays in force for everything else until Stage 5.
