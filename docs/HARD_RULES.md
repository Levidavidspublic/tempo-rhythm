# Tempo Flow — Hard Rules

**Read before touching code.** These are non-negotiables for every contributor — human, Cursor IDE, Cursor Cloud agent, plugin author. If anything in this file conflicts with a PRD or a prompt, this file wins. If you find a rule you disagree with, open an issue and discuss — do not silently ignore it.

> **Brought up to date on 26 December 2026 (Amit).** The rules that had been overtaken now say what is true today. The old wording is kept word for word in section 18, as history. Do not follow section 18.
> **Backend:** the app runs on InsForge (Postgres). Where a line below still says Convex, read it as the same rule for InsForge. `convex/` is old code and stays closed.
> **EXTRAPOLATED** marks a line that Amit has not said himself.

---

## 1. Product posture

Tempo Flow is an overwhelm-first personal operating system for neurodivergent people. Everything in the product serves that purpose:

- **Never shame the user.** Empty states, error messages, accountability features, and the coach must never imply failure or laziness.
- **Accept the user's reality.** If a user misses a habit for 10 days, the UI says "welcome back, want to start fresh?" — not "streak broken."
- **Accept-reject flow is law.** The AI never silently mutates user state. Every state mutation originating from the AI surfaces a confirm / edit / reject card in the UI, with preview.
- **Undo is a feature.** Every mutation that the AI performs is reversible with a one-click undo for at least 5 minutes after the fact.
- **Personalization is philosophy.** The schema is generic; the user's experience is personalized at the AI + render layer. Do not encode user-specific variants in schema columns.

---

## 2. Forbidden tech (never add as a dependency; never reference in code, env vars, or docs)

| Category | Forbidden | Use instead |
|---|---|---|
| Backend-as-a-Service | Supabase. Nothing new on Convex or Firebase | InsForge (see below) |
| ORM | Prisma, Drizzle, TypeORM, Mongoose | SQL migrations in `insforge/migrations/`, each with an undo in `insforge/undo/` |
| Auth | Auth0, Clerk, NextAuth, BetterAuth | InsForge sign-in with a code sent by email. A password exists only for the agent test account |
| Payments | Stripe, Polar, RevenueCat, Whop | Paddle. Tempo never shows a card field itself |
| AI provider SDKs | `openai`, `@anthropic-ai/sdk`, `@google/generative-ai`, `@mistralai/mistralai` | Native `fetch` on the server, through `apps/web/lib/ai/` (section 6.1) |
| Client state | Redux, Zustand, Jotai, Recoil, MobX | React state, and the saved rows on the server |
| HTTP | Axios, ky, got | Native `fetch` |
| Direct DB clients | `mongodb`, `pg`, `mysql2` | `@insforge/sdk` and the server operations in `apps/web/lib/server/ops/` |
| Hosting | Vercel (Amit, 2026-12-25) | The live site is on Hostinger |
| Styling | A second global utility-CSS stack on web, or downgrading `apps/web` off Tailwind v4 | **Web:** Tailwind CSS v4 (`@tailwindcss/postcss`). **Phone:** the new app starts from Expo's own starter. Its styling is OPEN. Nothing is copied from `apps/mobile` |
| Task trackers in agent spine | Notion, Linear, Airtable | GitHub Issues and the contracts in `docs/contracts/` |

**InsForge is the backend** (Amit, 2026-11-25). Use `@insforge/sdk`; never the `pg` client. InsForge has announced that its hosted service closes on 31 March 2027; its backend stays open source. So nothing new may depend on the hosted service alone.

If you believe you need one of these, open an issue first with the specific justification. Do not add it on your own authority.

---

## 3. License boundary rules

- Tempo Flow ships under the MIT License (Amit, 2026-12-24).
- **Do not add dependencies with licenses that restrict our ability to ship under MIT.** AGPL-licensed code is not acceptable as a direct dependency in the main application. LGPL dynamic linking is acceptable. MIT / BSD / Apache / MPL are all fine. ISC, Unlicense, CC0 are fine.
- **Preserve copyright headers** in any file copied or adapted from another project.
- **Never commit code from another project without verifying the license.** When in doubt, write it yourself.

---

## 4. Naming conventions

### Files

- React components: `PascalCase.tsx` (e.g. `TaskCard.tsx`, `CoachPanel.tsx`).
- Hooks: `useThing.ts`.
- Non-component TypeScript modules: `kebab-case.ts` (e.g. `parse-brain-dump.ts`, `confidence-router.ts`).
- Convex files: `kebab-case.ts` inside `convex/` (e.g. `convex/tasks.ts`, `convex/coach.ts`). **Exception:** multi-word modules must use `snake_case.ts` because the Convex platform rejects hyphens in module paths (e.g. `convex/lib/ai_router.ts`, not `ai-router.ts`).
- Route files (Next.js app router): Next conventions (`page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`).

### Identifiers

- Variables and functions: `camelCase`.
- Types and interfaces: `PascalCase`. Prefer `type` aliases over `interface` unless you need declaration merging.
- Constants: `SCREAMING_SNAKE_CASE` only for genuine compile-time constants (e.g. `MAX_BRAIN_DUMP_LENGTH`). Everything else is `camelCase`.
- Convex table names: plural, no prefix. `tasks`, `notes`, `journalEntries`, `libraryItems`, `coachMessages`. **Not** `t_tasks`, `tbl_notes`, etc.
- Convex query/mutation/action names: `camelCase` verbs. `listByUser`, `createTask`, `completeHabit`, `generatePlan`.

### Branch names

- `feat/<task-id>-<short-kebab>` e.g. `feat/T-042-brain-dump-extractor`
- `fix/<task-id>-<short-kebab>`
- `chore/<scope>-<short-kebab>`
- `docs/<scope>-<short-kebab>`

### PR titles

- Conventional Commits format: `feat(scope): short summary`, `fix(scope): ...`, `chore: ...`, `docs: ...`.
- Reference `TASKS.md` IDs in the body (`Task: T-042`).

---

## 5. Schema rules

Every table that holds something of a person follows these rules. The working example is any recent file in `insforge/migrations/`.

- **Owner.** `user_id uuid not null`. The server takes the owner from the session, never from the input.
- **Closed by default.** Row security is on. `public`, `anon` and `authenticated` get no direct rights. Access goes through one function for each area, `flow_<area>(u uuid, op text, a jsonb)`.
- **Additive only.** A migration adds; it does not drop or rename. Each has a tested undo in `insforge/undo/`.
- **Numbers.** A branch uses only its own block of migration numbers (`docs/contracts/tempo-wave.md`, section 4).
- **Soft delete.** What a person can see is deleted by setting `deleted_at`. Restore must be possible. Exceptions: RAM-only scanner rows, expired rate-limit rows, test fixtures, and an account past its 30 days.
- **Generic schema.** No columns for one person's own formatting. No table for one person.
- **Fixed choices** are a `check (... in (...))`, not free text.
- **Proof.** Every change is tested with a second account, which must read 0 rows of the first.

---

## 6. AI integration rules

### 6.1 Routing

- Every model call runs on the server, through `apps/web/lib/ai/provider.ts`, and passes the spending limit in `apps/web/lib/ai/budget.ts` first. Native `fetch`, no vendor SDK.
- **Model today:** DeepSeek V4.1 Flash on DeepInfra. The key's name is `DEEPINFRA_API_KEY`.
- **Limits today:** $5 a day for the test link (`TEMPO_AI_DAILY_BUDGET_USD`) and $5 a day for the agent test account. The check comes before the call.
- **Own keys:** a person may add a key from the list in `apps/web/lib/ai/byok.ts`. It is never shown again, and each answer says when it was used. A Claude plan sign-in never goes inside Tempo.
- **OpenRouter is never used.**
- **Medicine and danger:** a question about a medicine gets Tempo's own fixed words, never a model's. Words about wanting to die or self-harm open the help panel, also fixed.
- Tests use `AI_PROVIDER=fake`. A pass with the fake model does not prove the quality of an answer.

### 6.2 Accept-reject flow

- Everything the AI wants to save goes through `flow_proposals`. The screen shows a card with Accept, Edit, Reject and Undo. The real row is written only on Accept.
- The proposal payload must be a structured preview the UI can render, not a blob of model text.
- **Never save something the AI made up without the person's yes.**

### 6.3 Confidence router

Every AI-originating mutation carries a `confidence: number` in the range `[0, 1]`.

- **Today the AI always asks, whatever the confidence** (decision of the build lead, 23 December). The three steps below apply only once Amit switches automatic saving on.
- `confidence ≥ 0.8`: auto-apply, but show an inline undo toast for 5 minutes.
- `0.5 ≤ confidence < 0.8`: one-click confirm dialog.
- `confidence < 0.5`: open a clarifying dialog that asks the user the minimum questions needed to raise confidence (e.g. "Which test?", "Which 20th?", "How much time do you have?").

High-stakes categories (calendar events with real-world consequences, deletions, cross-user interactions, payments) always require confirm regardless of confidence.

### 6.4 RAM-only scanner rule

Any ingestion of third-party content (email, WhatsApp, Telegram, ChatGPT export, Claude conversation export, Obsidian vault, Apple Notes) must process in memory only:

- Raw message bodies **never** write to disk or Convex.
- The scanner extracts structured candidates (task, event, commitment, person mention), surfaces them for user approval via the accept-reject flow, and discards the source bytes when the action returns.
- Only the approved, derived records persist.
- If a user re-connects an integration, the scanner re-runs on the live source; there is no "historical cache" of raw content.
- Document the scanner entry point with a `// RAM-ONLY` comment and include a linter check (`bun run scan:ram-only-audit`) that fails if a scanner function persists raw content.

### 6.5 Coach personality setting

- `coach_settings.dial`, 0 to 10, default 5.
- `0` = warm, gentle, wisdom-forward mentor; `5` = peer friend; `10` = high-intensity accountability archetype (stern and direct).
- The user may override per session via the coach-settings panel.
- The system prompt for the coach includes a line: `"Current accountability dial: N / 10. Match tone accordingly."`
- Do not hard-code personality anywhere else. Tone comes from the dial only.

### 6.6 RAG retrieval

- Global RAG: default retrieval is hybrid — recent time-window (7 days) union semantic top-K union graph neighbors of any entity mentioned in the prompt.
- Scoped RAG (Tempo 1.5): when the user is in a notebook-scope session, retrieval is constrained to the selected notes, folders, projects, or tags.
- User setting `ragScope: v.union(v.literal("global"), v.literal("scoped"))` with scoped subject stored separately.
- Never include raw PII from other users in retrieval context. Tenant isolation is enforced at the Convex query layer (`userId` filter) before retrieval, not after.

---

## 7. Design system rules

### 7.1 Palette

The look is `docs/design/zen/DESIGN.md`, with the drawing Amit approved on 24 December: `docs/contracts/look/tempo.html`. Where the two differ, the drawing wins (EXTRAPOLATED: it is newer). Use the `--tp-*` tokens. No raw colours.

- Light and dark modes are both first-class.
- WCAG AA contrast minimum. AAA where reasonably achievable.
- Color-blind safe: never encode meaning in color alone. Pair every color with an icon, label, or pattern.

### 7.2 Typography

- Headings: Newsreader (serif).
- Body: Source Sans 3 (sans).
- Monospace: IBM Plex Mono.
- **OpenDyslexic:** user-toggleable from Settings → Accessibility. When enabled, all body copy switches to OpenDyslexic. Headings remain in Newsreader by default; a secondary toggle can switch headings too.

### 7.3 Components

- Use `shadcn/ui` primitives as the foundation on web. Customize tokens, not component internals.
- One set of clean parts for the whole app, shadcn/ui on Radix. Texture and shadows go on top. A part that still looks like the shadcn default is not finished.
- Shared tokens stay in one place. The new phone app uses the same names and values.
- Avoid arbitrary Tailwind values on new UI. If you need a new token, add it to the shared token source first.

### 7.4 Motion and feedback

- Default to `prefers-reduced-motion` respected.
- Haptics on mobile: tiny tap on task complete, medium on celebration milestones. Never on errors.
- Loading states: skeletons, not spinners, for content areas > 100 ms expected latency.

---

## 8. Accessibility rules

- **WCAG 2.1 AA minimum** across web and mobile.
- Screen-reader labels on every interactive element. Test with VoiceOver and TalkBack on real devices before shipping a feature.
- Keyboard navigation on web: every feature reachable without a mouse.
- Focus states visible. Never `outline: none` without a visible replacement.
- Touch targets ≥ 44x44 dp on mobile, ≥ 24x24 px on web with generous padding.
- Form inputs have associated `<label>` elements.
- Error text is programmatically associated with its field (`aria-describedby`).

---

## 9. Voice rules

- **Language: English only** (Amit, 2026-12-17). No new Hebrew screens or copy. A person may still write in any language.
- **Push-to-talk is on every plan.**
- **Live voice belongs to the $50 plan.** The $20 plan has none. How many minutes: OPEN.
- Live voice is not built in the Workspace yet. Nobody sells it before it works.
- **Tracking is in minutes of real audio**, not tokens. A `voiceSessions` row opens on session start with `startedAt`, closes with `endedAt`, and computes `durationMs`. The daily budget is the sum of `durationMs` for the user's local calendar day.
- Daily budgets reset at the user's local midnight (derived from `profiles.timezone`).
- When the minutes are used up, push-to-talk still works.

---

## 10. Privacy and compliance rules

- **GetTerms.io IDs** live in the hosting settings of the live site (Hostinger): `TEMPO_GETTERMS_PRIVACY_ID`, `TEMPO_GETTERMS_TERMS_ID`, `TEMPO_GETTERMS_COOKIES_ID`. They are embedded in `app/(legal)/*` routes.
- **DSR (Data Subject Request) button** lives at Settings → Account → Privacy. Clicking it triggers `convex/dsr.ts:requestDataExport` or `requestAccountDeletion`, which enqueue a job.
- **Data export** produces a ZIP of the user's data as JSON files, one per table. Generated by a Convex action, stored in Convex file storage, link emailed via Resend.
- **Account deletion** soft-deletes immediately (all rows for that `userId` set `deletedAt = Date.now()`), with a 30-day grace window where the user can restore. After 30 days, a scheduled job hard-deletes.
- **Privacy mode** (Tempo 1.5): the user may flag their account as "privacy mode," which forces on-device inference, disables third-party analytics (PostHog opt-out), and defers all sync to manual moments.
- **Analytics are opt-in.** `profiles.analyticsOptIn: v.boolean()`, default `false`. Opt-in is set in the onboarding privacy screen, and may be toggled in Settings → Privacy at any time.

---

## 11. Testing rules

- Every new server operation gets a test: the normal path, one error, and a second account that must see nothing.
- Every React component with meaningful logic gets a render test with `@testing-library/react` (web) or `@testing-library/react-native` (mobile).
- Every AI routing function (`route-by-task`, `confidence-router`) is unit-tested with a golden fixture set.
- **The guide is part of the test (Amit, 2026-12-26).** Whoever tests a screen writes its page of the user guide, for a brand-new person, in `docs/guide/`. Then a fresh tester does the job with only that page. If they get stuck, the screen or the page is not done. Details: `docs/contracts/week-28-dec.md`.
- PRs run: `bun run lint`, `bun run typecheck`, `bun run test`, `bun run scan:forbidden-tech`, `bun run scan:ram-only-audit`, `bun run scan:design-tokens`, `bun run check:notices` (see `docs/CI.md`). There is no `convex:schema-guard` script in root `package.json` today.
- All of these must pass before merge.
- **Merging (Amit, 2026-11-08; promotion flow 2026-11-27):** Agents may merge a PR when it is secure and every required check passes (CodeRabbit, CI), or when Amit explicitly says so. Promotion to production (master) follows the promotion flow in AGENTS.md (every 5 previews, the same checks, rollback as scoped in AGENTS.md, logged on Concord by the agent). A revert into master that is not from integration needs the config label and no ticket link to pass scope-guard. Never push directly to master, never use --admin, and never merge a REVIEW ONLY PR (policy: no workflow reads that label, so check it before every merge). No check is ever weakened.
- Jev checks removed on 2026-11-25 by Amit: "we're getting rid of the JEV checks in general. Was a mistake of mine." The former jev-judge workflow, process-check job, and "4 jev judge" merge-gate job are gone. Workflow and script files were moved to `_to_delete/jev-judge/` (never deleted). Do not add the Jev or process-check gates back. The OpenRouter exception existed only for Jev; do not use OpenRouter for anything else.

---

## 12. Git and PR rules

- **Never push to `master`.** All work lands through a pull request against `integration`. Promotion to `master` is only the AGENTS.md promotion flow, never a direct push and never `--admin`.
- **`master` is always deployable.** If a PR would break `master` once promoted, fix the PR or revert.
- **One logical change per PR.** Large features land as a stack of PRs.
- **PR description** must reference the `TASKS.md` task ID and include:
  - Summary (2–3 sentences, *why* not *what*)
  - Screenshots or screen recording for any UI change
  - Test plan (checkable boxes)
  - Acceptance criteria copied from `TASKS.md`
- **Reviewers** are required. For Cursor Cloud agent PRs, reviewer is the human (Amit) or a second agent flagged as `reviewer`. **Factory loops (Amit, 2026-10-06):** the reviewer is CodeRabbit, the only PR reviewer, on the loop's batch PR (`batch/<loop-id>` → `integration`, see `factory/LOOP.md`); component PRs pass CI and merge into the batch branch without their own review.
- **Conventional Commits** for commit and PR titles.

---

## 13. Secrets and env vars

See `docs/ENVIRONMENTS.md` for the full four-mode contract (dev / test / preview / deployment).

- **No secrets in the repo.** Ever. Use `.env.local` locally (git-ignored) and the hosting settings for deployed environments.
- **`.env.example`** is the canonical list. Every new env var is added there with a placeholder and a one-line comment.
- **Secret scanning** runs in CI (Gitleaks + TruffleHog in `.github/workflows/security.yml`). Never merge a PR where the scan fires.
- **AI and payment keys** are separate for each environment.
- **Paddle** secret keys stay on the server. Only Paddle's public client token may reach the browser.
- **Four-mode contract.** Dev, test, preview, and deployment are different environments with different trust gates. See `docs/ENVIRONMENTS.md`.
- **Env file precedence.** `.env.local` > hosting settings > `.env.example` (names only, never values). Never create `.env` (without `.local`) in any app workspace.

---

## 13.5 Ship state

- Every feature has exactly one state: `planned`, `coded`, `locally-tested`, `preview-tested`, or `shipped-and-running`.
- An agent MUST NOT describe a feature as "ready", "done", or "shipped" unless it is `shipped-and-running` (live on Hostinger, with the production InsForge database).
- Casual edits to a `shipped-and-running` feature either (a) re-verify the full ladder or (b) move the feature back to `coded`.
- `docs/SHIP_STATE.md` is the one-table source of truth. Reality wins — the table updates to match reality, not the other way around.

---

## 14. Owner-tag discipline

- **Only claim tasks whose owner tag matches your agent identity.** A `cursor-cloud-1` agent does not touch `cursor-cloud-2` work, and none of them touch `twin`, `pokee`, `zo`, or `human-amit` tasks.
- **Never ask a human to do work labeled for a code agent.** If a task is `cursor-cloud-2`, the cloud agent does it; Amit only reviews.
- **Never have a code agent click a web dashboard.** That is Twin's job. If a task genuinely requires a dashboard action, its owner tag is `twin` or `human-amit`, not `cursor-*`.

---

## 15. Ask-the-Founder queue

- What a person sends to the founder is saved in Tempo with who sent it, the screen, the words and the time, and shows on the admin screen. The table is not built yet: row 11 of `docs/contracts/week-28-dec.md`.
- Nothing is sent to another service.
- **Never surface another user's submission to any other user.** Transcript sharing requires explicit opt-in per submission.

---

## 16. Plugin boundary

(Applies from Tempo 1.5 onwards; enforce the plumbing from day one.)

- Plugins can declare permission scopes: `read:tasks`, `write:tasks`, `read:notes`, `write:notes`, `read:coach`, etc.
- Plugins receive scoped API tokens; they never see other users' data, never see credentials, and never make direct network calls outside their declared allowed domains.
- Plugins run in sandboxed iframes on web and in constrained Convex actions server-side.
- Plugin monetization happens on patronage platforms (Patreon, Ko-fi, Buy Me a Coffee, GitHub Sponsors). Tempo Flow takes no cut.

---

## 17. If a rule feels wrong

Open an issue with:

- The rule (quote it).
- The concrete scenario where it bites.
- Your proposed alternative.
- The downside of the alternative.

Rules are updated only via PR to this file, with reviewer approval from the project owner.

---

## 18. Replaced rules. History only, do not follow
Replaced on 26 December 2026. The number is the section each one stood in.

### Was in section 2
````text
| Backend-as-a-Service | Supabase | Convex, Firebase or InsForge (see below) |
````
````text
| ORM | Prisma, Drizzle, TypeORM, Mongoose | Convex `v.*` validators + `defineSchema` |
````
````text
| Auth | Auth0, Clerk, NextAuth, BetterAuth | Convex Auth |
````
````text
| Payments | Stripe SDK direct | RevenueCat (wraps Stripe, App Store, Play Store) |
````
````text
| AI provider SDKs | `openai`, `@anthropic-ai/sdk`, `@google/generative-ai`, `@mistralai/mistralai` | Mistral API via native `fetch` against `https://api.mistral.ai/v1/chat/completions` |
````
````text
| Client state | Redux, Zustand, Jotai, Recoil, MobX | Convex reactive queries are the state |
````
````text
| Direct DB clients | `mongodb`, `pg`, `mysql2` | Convex queries / mutations / actions |
````
````text
**Mobile:** NativeWind 4 with Tailwind 3.x in `apps/mobile` |
````
````text
| Task trackers in agent spine | Notion, Linear, Airtable | GitHub Issues + GitHub Projects + `TASKS.md` + Convex `agent_*` tables + Discord |
````
````text
**Firebase is allowed.** A change may move to production once it is proven in preview. (Amit, 2026-11-08. Supersedes the earlier Firebase ban in this table.)

**InsForge is allowed** (Amit, 2026-11-25). It is Tempo's next backend; see `docs/backlog/INSFORGE-MIGRATION-PLAN.md`. Use `@insforge/sdk`; never the `pg` client. Supabase and every other row above stay forbidden.
````

### Was in section 5
````text
Every Convex table must have, at minimum:

```ts
import { defineTable } from "convex/server";
import { v } from "convex/values";

export const tasks = defineTable({
  // Ownership — optional for Convex Auth transitional state and anonymous usage.
  userId: v.optional(v.string()),

  // Soft-delete + audit
  createdAt: v.number(),   // Date.now() at insert
  updatedAt: v.number(),   // Date.now() at every mutation
  deletedAt: v.optional(v.number()), // null/undefined = live; number = soft-deleted at

  // ...domain fields
})
  .index("by_user", ["userId", "deletedAt"])
  .index("by_user_updated", ["userId", "updatedAt"]);
```

Rules:

- **`userId` is `v.optional(v.string())`** on every table. Never `v.string()` (non-optional). Convex Auth has transitional states and some tables predate sign-in (e.g. onboarding brain dumps).
- **Every write sets `updatedAt: Date.now()`.** Never rely on Convex's internal timestamps for user-visible sort order.
- **Soft delete only.** Hard deletes are forbidden except for: RAM-only scanner staging rows, expired rate-limit buckets, and test fixtures. All user-visible data soft-deletes via `deletedAt`. Restore must be possible.
- **Indexes are mandatory.** Every table that is queried by `userId` has a `by_user` index. Do not scan.
- **Generic schema.** Do not add columns like `recipe_ingredients_json` or `routine_morning_block_id`. Those are `libraryItems` with a `type` field and a flexible `content` field. The AI layer handles per-user formatting.
- **Enumerations as `v.union` of literal strings**, not free-form strings. Example: `status: v.union(v.literal("todo"), v.literal("doing"), v.literal("done"), v.literal("archived"))`.
- **References are `v.id("otherTable")`** not raw strings.
- **No per-user variant tables.** Never `tasks_user_123`. All users share one `tasks` table; `userId` discriminates.

### Current repository (until migration tasks)

Several tables today use **`userId: v.id("users")`** tied to Convex Auth. That is acceptable until `docs/brain/TASKS.md` reconciliation migrates toward the optional-string `userId` pattern for anonymous onboarding. New code should prefer the PRD target when adding tables.
````

### Was in section 6.1
````text
- All LLM calls go through `convex/lib/ai_router.ts` using native `fetch` against `https://api.mistral.ai/v1/chat/completions`. No vendor SDKs. When a second consumer appears outside `convex/`, migrate the router to `packages/ai/src/router.ts` (same API).
- Three tiers, explicit at every call site:
  - **`fast` → `mistral-small-latest`** — classification, extraction, tagging, short chat turns, accept-reject card copy, confidence scoring.
  - **`balanced` → `mistral-medium-latest`** — coach conversations, planning sessions, brain-dump parsing, rewrites, journal reflection.
  - **`deep` → `mistral-large-latest`** — hard multi-step reasoning, long-context synthesis, rare escalations.
- Fallback policy: on `429 / 503 / timeout`, retry same tier once with 500 ms backoff, then surface a typed error. On `context_length_exceeded`, automatically escalate `fast → balanced → deep` and stop at the first that fits. No other silent escalation.
- Rationale: direct Mistral (EU-hosted, GDPR-native, no training on paid API data by default) gives better privacy posture and lower cost than OpenRouter for our workload. OpenRouter is no longer used.
- Default `safe_prompt: false` — accept-reject + confidence router already cover this; we don't need Mistral's additional opinionated filter.
````

### Was in section 6.2
````text
- Every AI-originating mutation goes through `convex/proposals.ts` — it inserts a proposal row, the UI renders a confirm / edit / reject card, and only on confirm does the real mutation run.
````
````text
- **Never call a mutation directly from an `action` with AI-generated arguments and no user confirm.**
````

### Was in section 6.3
````text
- `confidence ≥ 0.8`: auto-apply, but show an inline undo toast for 5 minutes.
````

### Was in section 6.5
````text
- `profiles.coachDial: v.number()` in the range `[0, 10]`, default `5`.
````

### Was in section 7.1
````text
The "Soft Editorial" palette is defined in **`packages/ui`** and **`apps/web/app/globals.css`** (Tailwind v4 `@theme` / CSS variables). Prefer semantic utilities — avoid arbitrary hex and one-off arbitrary sizing unless a token exists.
````

### Was in section 7.2
````text
- Body: Inter (sans).
````

### Was in section 7.3
````text
- On mobile, NativeWind-styled equivalents live in `packages/ui/src/native/`.
````
````text
- Shared design tokens (colors, spacing, radii, shadows, type scale) consolidate in **`packages/ui`** and web **`globals.css`**; mobile maps the same semantics through NativeWind.
````

### Was in section 9
````text
- **Walkie-talkie (push-to-talk) voice is universal** across all tiers.
- **Live (streaming) voice is minute-capped** per tier:
  - Basic: 30 minutes per day
  - Pro: 90 minutes per day
  - Max: 180 minutes per day
````
````text
- Session start checks available budget; if < 1 minute remains, walkie-talkie remains available, live voice is gated behind an upgrade prompt.
````

### Was in section 10
````text
live in Vercel / EAS env vars:
````

### Was in section 11
````text
- Every new Convex mutation gets at least one test (`convex/<module>.test.ts`) — happy path + one error case minimum.
````

### Was in section 13
````text
Use `.env.local` locally (git-ignored) and Vercel / EAS env var config for deployed environments.
````
````text
- **Mistral keys** are scoped per environment and rotated quarterly.
````
````text
- **RevenueCat** public keys are safe to ship client-side. Secret keys only in server-side Convex actions.
````
````text
`.env.local` > Vercel/Convex/EAS dashboards > `.env.example`
````

### Was in section 13.5
````text
(live on production Vercel + production Convex)
````

### Was in section 15
````text
- Submissions land in Convex `askFounderQueue` with `userId`, `subject`, `body`, `priority: v.union(v.literal("low"), v.literal("medium"), v.literal("high"))`, `createdAt`.
````
````text
- A Convex HTTP action `/ask-founder/webhook` notifies Pokee, which routes to a Google Sheet + Discord + optional SMS to the founder.
````

---

*Last revised: this document is versioned with the repo. Check `git log docs/HARD_RULES.md` for history.*
