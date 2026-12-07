# /pr — open a Tempo Rhythm pull request

Use this when the user types `/pr`. Follow @AGENTS.md and @factory/LOOP.md with
@.cursor/rules/tempo-git-workflow.mdc.

Follow these steps in order. Stop and surface a checkpoint on any failure.

## 1. Confirm the branch is a feature branch

Run `git branch --show-current`. It MUST match one of:

- `t/<issue-number>-<short-slug>`
- `chore/<scope>-<short-kebab>`
- `docs/<scope>-<short-kebab>`

If the branch is `master` or the pattern does not match, stop and tell the user
to create a correctly-named branch first. Never push to `master`.

## 2. Confirm the working tree is clean and commits are conventional

- `git status --porcelain` must be empty. If not, ask the user whether to commit
  or stash — do not silently commit for them.
- `git log origin/integration..HEAD --pretty=%s` should show Conventional Commits
  messages. If any commit is non-conventional, offer to `git commit --amend` or
  add a conventional reword, but only with explicit user approval.

## 3. Push the branch

```
git push -u origin HEAD
```

## 4. Build the PR body from the template

- Read `.github/pull_request_template.md` into a temp file.
- Include `Closes #<issue>` for a ticket PR. A guarded configuration PR follows the separate owner-approved config route in AGENTS.md.
- Derive the summary from the last 1–3 commit messages on this branch
  (`git log origin/integration..HEAD --pretty=%B`).
- Record acceptance criteria, actual check results, and supporting evidence.
- Tick the correct owner tag checkbox based on the agent's identity (per §14).
  Code agents never tick `human-amit`, `twin`, `pokee`, or `zo`.

## 5. Open the PR

```
gh pr create --draft --base integration \
  --title "<Conventional Commits title derived from the branch>" \
  --body-file <tempfile>
```

Use the factory-assigned batch base in place of `integration` for a component PR routed to that batch. Leave production promotion to the policy in AGENTS.md.

## 6. Report back

- Print the PR URL returned by `gh pr create`.
- Report the evidence and current check status. The factory workflow handles review readiness.

## 7. Hand off to the merge flow

Opening a draft does not authorize a merge. CodeRabbit reviews the integration candidate according to AGENTS.md and factory/LOOP.md. Continue with the ticket checks and let the existing factory merge flow merge eligible work after its gates pass.
