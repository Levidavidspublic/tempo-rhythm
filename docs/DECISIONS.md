# Project decisions

## 2026-12-17 — Testers use the live site

Owner decision: testers use the live site, `https://tempoflow.dev`. There is no separate tester site and no preview link for testers. Anyone can open sign-in. Only approved emails get in. The list of approved emails lives in the server settings, never in the repo. Rule: `docs/HARD_RULES.md` §13.6. Details: `docs/RELEASE.md`, "Who gets in". Ticket #2307.

## 2026-12-02 12:16 IST — Convex freeze exception (S2 / PR #2070, ticket #2069)

Amit approved, relayed by his Claude orchestrator: "I give the approval for the Convex sections and all of the repos as needed" (explicitly including Tempo rank 4).

Scope: the production lock on the mock paid-upgrade path in `convex/users.ts` and `convex/lib/subscriptionGuards.ts`, plus the web callers (`apps/web/config/appConfig.ts`, `apps/web/components/payments/PaywallModal.tsx`) and their tests. Rule 4 stays in force for everything else until Stage 5.
