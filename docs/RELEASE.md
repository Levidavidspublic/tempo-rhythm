# Release flow

Amit, 2026-12-15. The live site updates only from the `release` branch.

```
ticket PRs ──► integration ──► release PR ──► preview + CodeRabbit ──► Amit merges ──► live site
             (automatic checks)  (integration → release)
```

## Steps

1. **Tickets → integration.** Each ticket PR targets `integration`. It merges by itself (auto-merge)
   once the required checks are green: `ci`, `e2e-preview`, `secret-scan`, `config-guard`,
   `scope-guard`. CodeRabbit does not review these PRs.
   CodeRabbit reviews only the integration → release PR; nobody (agent or script) asks it to review any other PR.
2. **Release PR.** When a batch is ready, Amit opens one PR from `integration` into `release`.
3. **Preview + CodeRabbit.** Hostinger builds a preview of the release PR. `release-pr-label.yml`
   adds the `release-review` label, and CodeRabbit reviews the PR (it reviews labelled PRs only;
   see `.coderabbit.yaml`). The same five checks run, plus the `CodeRabbit` check. On a release PR
   `e2e-preview` must test the real Hostinger preview: it has no local fallback, and it fails closed when
   no preview is configured (`FACTORY_HAS_PREVIEW` is not `true`).
   **Owner label.** `config-guard` and `scope-guard` waive their ticket, scope and guarded-file rules for a
   release PR only while it carries the `release-approved` label, added by Division6066 on the current head
   commit. Amit adds it once he has checked that head. Any later push to `integration` changes the head and
   makes the label stale: remove it and add it again. Not `release`: that label marks the older flow's
   automated Release PR. CI and Security also re-run when a PR's base is changed to `release` (`edited`).
4. **Merge = deploy.** Amit merges the release PR. Hostinger's Git auto-deploy builds `release`
   and the live site serves it. Nobody pushes to `release` directly.

   Until the follow-ups are built, Amit checks four things by hand:
   - **Before merging:** CodeRabbit left an **APPROVED review on the current head commit**. A green
     `CodeRabbit` check alone is not enough: it can also mean the review was skipped (follow-up #2276).
   - **Before merging:** the "Before promotion" checks in `docs/operations/hostinger-insforge-release.md`
     (InsForge migration ledger, approved account gates, recorded recovery build) (follow-up #2277).
   - **Before merging: compare the InsForge migration ledger with production by hand.** This release flow
     does not run the older master flow's production-readiness job, so nothing else checks it. In Actions, run
     **InsForge production migrations** (`insforge-deploy-production.yml`) from `integration` with
     `reviewed_sha` = the release PR's head commit and mode **`plan`**, the read-only verify mode (it compares
     the tracked migrations with the production ledger and applies nothing). It must pass and print
     `Pending: 0`. If anything is pending, or it fails, do not merge: apply the migrations through that
     workflow's `apply` mode first (owner decision), then run `plan` again.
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
  - Whoever merged it re-checks the open release PRs straight away.
  - Every open release PR is updated with the latest `release`. Its head is `integration`, which only
    changes through PRs, so GitHub's "Update branch" button cannot be used: bring the recovery change into
    `integration` with a normal PR (step 3 of "Recover the live site").
  - That new head commit re-runs `e2e-preview` (it runs on every push to the PR) on the combined code.
    The release PR may merge only after that new preview and all required checks, plus the CodeRabbit
    approval, pass on the new head commit.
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
   Open the PR into `release`. Every recovery PR needs the `config` label (added on its current head) and no
   ticket link, or scope-guard rejects it. It needs the same checks and a CodeRabbit approval; Amit merges it.
   Then check the public health endpoint reports the revert's merge SHA.
3. Bring the same app-only revert (or a checked fix) into `integration` with a normal PR before the next release PR.
4. Details (schema compatibility, CDN purge): `docs/operations/hostinger-insforge-release.md`,
   "Recover a failed release".

## First release PR (one time)

`config-guard`, `scope-guard` (and the labeller) run with `pull_request_target`, which reads the
workflow file from the base branch. `release` was created from the live commit, before `release` was
added to those workflows, so on the very first release PR they do not start: add the `release-review`
label by hand, and the two guard checks need a one-time owner decision (see the config PR). From the
second release PR on, `release` has the new workflows and everything runs by itself.
The `release-approved` rule is read from `release` too, so it applies from the release after the one that
brings it in.
