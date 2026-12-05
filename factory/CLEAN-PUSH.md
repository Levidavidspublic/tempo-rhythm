# Clean ticket pushes

Start from the ticket's assigned base and claim the files through Concord. Commit only the SCOPE and MUTATES changes on its ticket branch. For a ticket targeting integration, compare the entire branch to current integration.

1. From the repository root, run `node scripts/factory/agent-clean-push.mjs`. It checks the open issue, branch history, conflicts and both paths of a rename. A nonzero exit blocks the push.
2. Prepare the pinned toolchain with `bun install --frozen-lockfile` and Node 24. In the trusted build checkout, run `node scripts/factory/agent-clean-push.mjs --checks` and the ticket's DONE command. If a check fails, rerun the named package command to see its first error. Keep the actual error and the tested commit in the PR.
3. Push the ticket branch with a normal fast-forward push. Use the repo's ticket or batch destination and its existing review process. A ticket PR links its issue. Guarded config changes go through their own config PR and current-head approval.
4. For a PR into integration, run `node scripts/factory/agent-verify-pr.mjs <PR-number> <full-tested-commit>`. It reads the live required checks and compares the requested commit with GitHub before and after reading the results. Rerun it after CI completes or the base changes.

For a failed job, open the first failing child job on the reported commit. For a job with zero steps, inspect the GitHub runner or approval annotation. A successful local build proves compilation. Verify the preview, actual account and data paths, and the repository's independent review before shipping.

The commands service ordinary ticket branches targeting integration. Follow the existing batch, promotion and protected-config workflows for their respective branches. If the build rewrites tracked generated files, inspect the diff and record the compiler result before repeating the scope check in a clean checkout of the identical commit.
