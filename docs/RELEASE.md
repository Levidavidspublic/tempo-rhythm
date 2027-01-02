# Release flow

## History

- **15 December 2026.** Amit moved the live site to `release`. At first, CodeRabbit reviewed only
  PRs into `release`. Ordinary ticket PRs went through automatic checks.
- **26 December, 22:14.** Amit added a review of the parts bringing the December build into `integration`.
- **27 December, 11:37.** Amit allowed the build lead to add `release-approved` and release at most
  once every five hours if all six conditions were met and the lead recorded the approval in a comment.
  The guards do not implement that delegation. The older production workflow (`release.yml`) also
  requires Division6066 as both actor and triggering actor.

## Current procedure

Only Amit (Division6066) adds `release-approved` and merges the release PR. The build lead hands
the checked commit to Amit. Hostinger deploys the live site only from `release`.

1. **Integration.** Ordinary ticket PRs merge automatically after `ci`, `e2e-preview`, `secret-scan`,
   `config-guard` and `scope-guard` pass. CodeRabbit is not a required check on `integration`.
   Since 26 December, CodeRabbit first reviews the parts bringing the December build into
   `integration`, then reviews the release.
2. **Release review.** Amit opens the release PR from `integration` into `release`. For the December
   build, CodeRabbit reads the release in **five reading copies**. These are review-only PRs.
   **Never merge a reading copy.** After pushing new commits to one or more copies,
   post `@coderabbitai review` once per copy that changed. Automatic re-review is off.
   Before merging the release PR, Amit verifies that CodeRabbit itself has left an **APPROVED**
   review on **all five** copies, each on its current head commit. The branch checks do not verify those five approvals.
3. **Preview and checks.** Hostinger builds a preview of the release PR. For same-repository PRs
   into `release`, `release-pr-label.yml` adds `release-review` automatically to trigger review
   (see `.coderabbit.yaml`). After new commits to the release PR, request its review once with
   `@coderabbitai review`. The same five checks run, plus the `CodeRabbit` check. On a release PR
   `e2e-preview` must test the real Hostinger preview. It fails when no preview is configured
   (`FACTORY_HAS_PREVIEW` is not `true`).
   **Owner label.** `config-guard` and `scope-guard` waive their ticket, scope and guarded-file rules for a
   release PR only while it carries the `release-approved` label, last added by Division6066 on the current head
   commit. Amit verifies the head just before adding the label. After a push to `integration`, Amit checks
   the new head, removes the stale label and adds it again. The `release` label marks the older
   flow's automated Release PR. CI and Security also re-run when a PR's base is changed to `release` (`edited`).
4. **Merge = deploy.** Amit merges the release PR. Hostinger's Git auto-deploy builds `release`
   and the live site serves it. Nobody pushes to `release` directly.

   Amit also checks the following by hand.
   - **Before merging:** verify the **APPROVED** review on the current head of each PR under
     review, including all five reading copies. A green
     `CodeRabbit` check on the release PR can also mean the review was skipped (follow-up #2276).
   - **Before merging:** the "Before promotion" checks in `docs/operations/hostinger-insforge-release.md`
     (InsForge migration ledger, approved account gates, recorded recovery build) (follow-up #2277).
   - **Before merging: compare the InsForge migration ledger with production by hand.** This release flow
     does not run the older master flow's production-readiness job, so nothing else checks it. In Actions, run
     **InsForge production migrations** (`insforge-deploy-production.yml`) from `integration` with
     `reviewed_sha` = the release PR's head commit and mode **`plan`**, the read-only verify mode (it compares
     the tracked migrations with the production ledger and applies nothing). It must pass and print
     `Pending: 0`. If anything is pending, or it fails, do not merge: apply the migrations through that
     workflow's `apply` mode first (owner decision), then run `plan` again.
     The plan holds only for the commit it ran on. After any push to the release PR, run `plan` again with the new
     head commit as `reviewed_sha`, and merge only while the PR's head is still the `reviewed_sha` of the last passing plan.
   - **Before merging:** if a recovery change merged into `release` after this PR's preview ran, the PR has
     been updated with it and `e2e-preview` and the other checks passed again on the new head commit
     (see "Open release PRs after a recovery change" under Rules).
   - **After merging:** the public health endpoint reports the full merge commit SHA. A green merge only
     starts the Hostinger build; a failed build keeps serving the old one (follow-up #2277).

## Rules

- `release` is protected by the `factory-release` ruleset: changes only through a PR, the five checks
  plus `CodeRabbit` must pass, no force-push, no deletion. The branch does not have to be up to date
  with `release` (strict mode is off, as on the older `master` flow).
- **Open release PRs after a recovery change.** Because strict mode is off, GitHub does not make a release
  PR pick up changes that land on `release` after its preview passed. `e2e-preview` tests the PR's head
  commit on the Hostinger preview, so a release PR is only checked on what will go live if its head already
  contains everything on `release`. So, after any recovery change merges into `release`:
  - Amit re-checks the open release PRs straight away.
  - Every open release PR is updated with the latest `release`. Its head is `integration`, which only
    changes through PRs, so GitHub's "Update branch" button cannot be used: bring the recovery change into
    `integration` with a normal PR (step 3 of "Recover the live site").
  - That new head commit re-runs `e2e-preview` (it runs on every push to the PR) on the combined code.
    Amit repeats the review and owner approval steps above and merges only after the new preview,
    required checks and approvals cover the updated code.
- `integration` keeps its own ruleset (`factory-integration`), unchanged.
- Hostinger's Git auto-deploy branch was switched to `release` on 2026-12-15 at 15:43.
- Owner check: before each release merge, verify in Hostinger that the auto-deploy branch is still `release`.
- A failed Hostinger build keeps serving the previous build, so the live site stays up.
- `master` is the older promotion branch. It is left as it was and is not used by this flow.

## Recover the live site

1. In Hostinger's Deployments panel, roll back to the last good build. Check that the public health
   endpoint reports that build's full SHA.
2. If no stored build is available, **revert on `release`, not on `master`**: Hostinger builds `release`,
   so a master revert does not change the live site. Start a branch at current `release` and revert **only
   the app changes** of the bad release (restore them from the last good revision). Keep the release and
   check setup as it is on `release`: `.github/workflows/**`, `scripts/factory/**`, the Hostinger build entry
   point, the health endpoint and applied migration files. Do **not** revert the whole release merge commit:
   that can remove the release workflows and guard checks, and later release PRs would then miss required
   checks. Details: "Recover a failed release", step 4, in `docs/operations/hostinger-insforge-release.md`.
   Open the recovery PR into `release` with no ticket link and the `config` label on its current head.
   If it changes guarded files, `config-guard` requires Division6066 to open it and add `config` on its current head.
   The `release-approved` waiver applies only to PRs from `integration`. The recovery PR needs the
   same checks and a CodeRabbit approval on its current head commit. After each push to it, comment
   `@coderabbitai review` once. Amit merges the recovery PR.
   Then check the public health endpoint reports the revert's merge SHA.
3. Bring the same app-only revert (or a checked fix) into `integration` with a normal PR before the next release PR.
4. Details (schema compatibility, CDN purge): `docs/operations/hostinger-insforge-release.md`,
   "Recover a failed release".

## Release PR guards

`config-guard`, `scope-guard` (and the labeller) run with `pull_request_target`, which reads the
workflow file and the guard scripts from the default branch, `integration`, not from `release`. So they
run on the very first release PR too, with the rules that are on `integration`. The `release-approved`
rule applies to every `integration` → `release` PR, including the first one. Both guards check the
file list and the current owner label. On those PRs, `scope-guard` skips the ticket rules, so
“Closes #N” lines are allowed.
