<!--
Tempo Rhythm PR template. Follow AGENTS.md, docs/HARD_RULES.md and factory/LOOP.md.
-->

## Summary

<!-- 2–3 sentences. Explain *why* this change exists, not *what* files moved. -->

## Linked issue

<!-- Choose the route that applies and state it here.
- Product ticket: add `Closes #<issue number>` for the scoped GitHub issue.
- Factory batch: add one `Closes #<issue number>` per included ticket and list the component PRs. Follow factory/LOOP.md for combined scope and evidence.
- Guarded config: state the exact paths, purpose and current-head owner authorization. Use the separate config route without a closing issue reference.
Write the real issue number or the applicable reason that no issue closes. -->

## Screenshots / screen recording

<!-- Required for any UI change (web or mobile). Paste images or a short clip.
     For non-UI changes, write "N/A — no user-visible surface". -->

## Test plan

- [ ] Local `bun run typecheck` passes
- [ ] Local `bun run lint` passes
- [ ] Relevant unit / integration tests passed
- [ ] Manual QA steps performed (list them below)
- [ ] Reproduces the acceptance criteria below

<!-- Record commands, outcomes and current-head hosted checks. Explain any inapplicable or pending item. -->

## Acceptance criteria

<!-- Copy the linked issue acceptance criteria. For a guarded config PR, state the authorized outcome and the evidence that verifies it. -->

## HARD_RULES compliance checklist

Read @docs/HARD_RULES.md before ticking. Unchecked boxes must have a note.

- [ ] No forbidden tech added (§2): no Supabase, Prisma/Drizzle, Clerk/Auth0/NextAuth, direct OpenAI/Anthropic/Google AI SDKs, Redux/Zustand/Jotai, Axios.
- [ ] AI-originated state changes surface an accept / edit / reject card with preview (§1, §6).
- [ ] Schema changes respect `v.*` validators, indexes, soft-delete, and RAM-only fields (§5).
- [ ] Styling uses design tokens from `packages/ui` — no ad-hoc hex or rogue Tailwind utilities (§7).
- [ ] Accessibility: keyboard nav, focus-visible, `prefers-reduced-motion`, color contrast (§8).
- [ ] No secrets committed; new env vars documented in `.env.example` with a one-line comment (§13).
- [ ] Voice rules honored — never shame the user; empty states are kind (§1, §9).

## Owner tag

<!-- Record the actual assigned owner or lane. Use the established ticket tag when present. For guarded config, identify the authoring role and current-head owner authorization separately. -->

## Reviewer

<!-- For a component PR targeting its batch branch, point to the batch review route in factory/LOOP.md. For an integration candidate, record current-head CodeRabbit review status and outstanding findings. Record fallback evidence only when the product's authorized review gate permits it. Owner config approval is separate from independent review. -->
