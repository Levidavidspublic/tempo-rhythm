# DEPLOY: how Tempo reaches preview and the live site

Updated 2026-12-16 (ticket #2305). **The release flow is `docs/RELEASE.md`. Read that file to ship.** This page says where things run and keeps the older flows as marked history.

## Now (16 Dec 2026)

**Verdict.** Production changes only when Amit merges the integration→release PR. Hostinger's Git auto-deploy builds `release` and serves the live site. The backend is InsForge. Nothing here uses Vercel or Convex.

| | Preview (internal testing) | Live |
|---|---|---|
| Branch | `integration` | `release` |
| Front end | A Hostinger preview per PR. The address in `FACTORY_HOSTINGER_PREVIEW_URL` is the live site itself, not a preview (checked in Hostinger, 2026-12-17). Which site serves `integration`: UNKNOWN | Hostinger, `https://tempoflow.dev` (health: `https://www.tempoflow.dev/api/health`) |
| Backend | InsForge preview project (repo variable `INSFORGE_PREVIEW_ORIGIN`) | InsForge `https://2idj6qn3.eu-central.insforge.app` |
| Database changes | `insforge-deploy.yml` on a push to `integration` (when `INSFORGE_DEPLOY_ENABLED` is `true`) | `insforge-deploy-production.yml`, Amit only: `plan` must print `Pending: 0` before the release PR merges |
| Who ships | agents merge ticket PRs when the five required checks pass | Amit merges the integration→release PR |

Steps, in order (full detail in `docs/RELEASE.md`):

1. Ticket PRs merge into `integration` on `ci`, `e2e-preview`, `secret-scan`, `config-guard` and `scope-guard`.
2. Amit opens one PR from `integration` into `release`. Hostinger builds its preview; CodeRabbit reviews it.
3. Amit checks the head, adds `release-approved` on that head, and runs the InsForge production `plan` with `reviewed_sha` = the PR head.
4. Amit merges. Hostinger builds `release`. The health endpoint must report the full merge commit SHA.
5. Recovery: roll back in Hostinger's Deployments panel, or open a recovery PR into `release` (`docs/RELEASE.md`, "Recover the live site"; `docs/operations/hostinger-insforge-release.md`).

Package manager: Bun 1.3.9 (Amit, 16 Dec: "Bun: it's always Bun").

UNKNOWN: how Hostinger's Git auto-deploy installs and builds this Bun repo. The bundle section below (27 Nov) says Hostinger cannot install with Bun and must not be pointed at a git branch; `docs/RELEASE.md` (15 Dec) says Hostinger's Git auto-deploy builds `release`. See "Open questions for Amit".

## Legacy: one-click release to `master` (Vercel + Convex). History, do not use

The sections below describe the older promotion flow: `.github/workflows/release.yml` ("Release to production"), `release-go.yml` and `scripts/factory/release-gate.mjs`, which open and merge an integration→`master` PR and deploy through Vercel and Convex. **The live site no longer builds from `master`** (`docs/RELEASE.md`), so nothing here changes production. Kept as a record until those workflows are retired by a config PR.

### The button

1. GitHub → **Levidavidspublic/tempo-rhythm** → **Actions**.
2. Left list: **Release to production**.
3. Right side: **Run workflow** ▾ → branch **integration** (the default) → leave **Dry run** unticked → green **Run workflow**.

That is the only click. Only your account (Division6066) can run it. Anyone else's run stops in the first step.
Tick **Dry run** to run the whole gate without merging. Nothing goes live in a dry run.

### Release by comment (`go`)

A second way to start the same release. The gate below does not change. Workflow: `.github/workflows/release-go.yml`. Script: `scripts/factory/release-go.mjs`.

1. Each time integration changes, **release-go** checks that commit: full CI, secret scans since master, and the signed-in preview acceptance (a throwaway test account on preview.tempoflow.dev). No code review here. Bugbot or CodeRabbit still reviews once, inside the release.
2. It writes the result into one comment on the open Release PR (`Release YYYY-MM-DD`, label `release`): the commit, the preview link, pass or fail for each check, and whether Convex prod will deploy. The same comment is updated every time.
3. Walk the preview. Then read the comment. When it says **ALL PASSED** and "Comment `go` to release this commit.", comment exactly `go` on the Release PR.
4. The workflow checks again: you wrote it, the text is `go`, the check is for the current integration commit and passed, the comment did not change after your `go`, your `go` is less than 30 minutes old, the factory is not paused, and no release is already running. Then it starts **Release to production** (not a dry run) as you, reacts 🚀 and replies with the run link. From there it is the same release as the button.
5. If any of those fail, it replies once with the reason and starts nothing. Any other comment is ignored.

The button above still works exactly as before.

Good to know:
- `go` releases the commit named in the comment. If integration moves, wait for the new comment, then comment `go` again.
- If Vercel did not build the latest commit (no app change, for example only docs or workflows), preview acceptance can't run, so `go` is refused. Use the button: it tests the integration preview in that case.
- Each check sends one coach message on preview (a little provider credit).
- One-time setup: the `FACTORY_BATCH_TOKEN` token also needs **Actions: Read and write**. It starts the release and the preview acceptance as you.

### What it checks (the second gate)

All checks run on the exact integration commit you released (the "gate SHA").

1. **Preflight.** Pins the gate SHA. Checks that master can take the release: rulesets, history, merge method, token. A real run stops here if something is wrong. A dry run reports it and keeps going.
2. **Release PR.** Opens or updates one PR, integration → master, titled `Release YYYY-MM-DD`, label `release`, opened by Division6066.
3. **Full CI** on the gate SHA: lint, typecheck, unit tests, scans (forbidden tech, RAM-only, design tokens), third-party notices, local Playwright E2E, build.
4. **Secret scans**: gitleaks, trufflehog, scanner self-test. They cover every commit since master.
5. **Playwright against the integration preview.** It waits for the Vercel preview of the gate SHA. It runs the whole suite there with the protection bypass. If Vercel skipped that commit (no app change), it tests preview.tempoflow.dev, which serves the same app code.
6. **One code review** of the whole release PR. Which reviewer runs is the repo variable `RELEASE_REVIEWER`: `bugbot` (default) or `coderabbit`. It runs only after steps 3 to 5 are green. If that reviewer already finished this exact SHA, that review counts. Otherwise the workflow posts one request (`@cursor review` or `@coderabbitai review`). A CodeRabbit status whose description says the review was skipped does not count as a pass.

Any red check or any review finding stops the release. The PR gets `blocked:amit` and a comment that lists what failed. There is no auto-fix on a release. Fix it on integration, then click again.

### Then it ships (real run only)

7. Waits until GitHub says the release PR can merge (the master ruleset's required checks are green).
8. **Convex prod** (precious-wildcat-890) deploys only if `convex/` changed since master. It deploys before the web, so the new web never calls missing functions.
9. Merges the release PR, pinned to the gate SHA. If integration moved during the gate, the merge refuses and you click again.
10. Checks that master now has exactly the tested code (master's tree equals the gate SHA's tree).
11. The master push makes Vercel deploy **tempo-web** to production. The workflow waits for that deployment to be READY.
12. Calls https://www.tempoflow.dev/api/health and checks it reports the new master commit.
13. Writes the result in the run summary and as a comment on the release PR.

### How long

Usually about 20 to 35 minutes:
- preflight and the PR: 1 to 2 min
- CI, scans and preview E2E, in parallel: about 5 min
- Code review: about 5 to 15 min for Bugbot, up to about 45 min for CodeRabbit
- Convex (only when it changed): about 2 min
- Vercel production build: about 3 to 5 min, then the health check

Hard limits: 35 min for Bugbot, 45 min for CodeRabbit, 60 min for the PR checks, 30 min for the Vercel deployment.

### What you'll see

- The run page shows each job: preflight, release PR, gate CI, gate secret scans, gate E2E on preview, gate code review, gate verdict, release PR mergeable, Convex prod deploy, merge + verify production.
- Green run = live. The summary shows the merged master commit, the Vercel deployment link, and "commit … matches" from /api/health.
- Red run = stopped. The summary and the PR comment say where and why. If it stopped before the merge, nothing changed in production.
- Dry run = it stops after "gate verdict" with "Dry run: release gate GREEN" (or red), and a PR comment.

### Roll back (manual, never automatic)

**Web (Vercel, seconds):**
1. vercel.com → team **amit-levins-projects** → project **tempo-web**.
2. Production Deployment tile → **Instant Rollback** → pick the previous production deployment → **Continue** → **Confirm Rollback**. (Or Deployments tab → ⋮ on that row → Instant Rollback.)
3. CLI alternative: `vercel rollback <previous-deployment-url> --scope amit-levins-projects`.
4. Important: after a rollback Vercel stops putting new master pushes live. Before the next release, open tempo-web and click **Undo Rollback** (or `vercel promote <deployment-url>`). If you don't, the next release builds but stays hidden, and the health check fails.

**Convex (only if that release deployed Convex):**
1. Convex dashboard → production deployment **precious-wildcat-890** → Deployments → promote the previous deployment.
2. Or check out the last good commit and run `npx convex deploy` with the prod deploy key. Never paste the key anywhere.

**The code:** the bad change is still on master and integration. Revert it on integration with a normal PR, then click Release again.

### One-time setup before the first real release (Amit, in GitHub settings)

Status 6 Oct 2026, ~12:50 IDT. Steps 2 to 6 are **done** (approved by Amit 12:44 IDT; JSON backups of every setting before the change are kept outside the repo). Only step 1, the token, is still open.
The workflow checks all of these in preflight and names any that are missing. A dry run works before they are done. It just reports them.

1. **Release token (OPEN).** Add repo secret `FACTORY_BATCH_TOKEN`: a Division6066 fine-grained token, repo tempo-rhythm only, 365 days max. Permissions: Contents, Pull requests, Issues and Workflows = Read and write; Administration = Read only, so preflight can read master protection (Metadata read is automatic). The repo is public, so reading checks and deployments needs nothing extra. The workflow uses it to open the PR, ask for the code review, label and merge. Workflows write is needed because a release merges workflow files into master.
2. **(done)** **factory-live ruleset** (Settings → Rules → Rulesets → factory-live): delete the rule **Restrict updates**. With no bypass list, it blocks every merge into master, including yours. Also untick **Require branches to be up to date before merging**. Keep the 5 required checks.
3. **(done)** **Classic master protection** (Settings → Branches → master): untick **Require branches to be up to date** and **Require linear history**.
4. **(done)** **Allow merge commits** (Settings → General → Pull Requests). The release uses a merge commit, so master keeps integration's history and the next release has no conflicts. The integration merge queue stays squash.
5. **(done: integration 58c296b, tree unchanged; temporary bypass removed)** **One-time history sync.** Today master's tip (007d28a, the 4 Oct squash of #327) is not in integration's history. That makes integration → master conflict in 40 files. Record it once in integration with a merge that changes no files. Integration's ruleset allows no direct push, so add yourself as a bypass on factory-integration for a minute, then:
   ```bash
   git fetch origin
   git checkout -B release-sync origin/integration
   git merge -s ours origin/master -m "sync: record master in integration history (no file changes)"
   git diff --stat origin/integration HEAD   # must print nothing
   git push origin release-sync:integration
   ```
   Then remove the bypass. Alternative: reset master to 06bde50, which has the same files as 007d28a. That is a force push to master, so it is your call.
6. **(done)** **Convex prod key** (only when a release changes `convex/`, which the first one does): environment secret `CONVEX_DEPLOY_KEY_LIVE` on the GitHub environment **Production**. It must be a deploy key for `prod:precious-wildcat-890`. The workflow checks the prefix and never prints it.
   Recommended hardening (still open): Settings → Environments → **Production** → Deployment branches and tags → **Selected branches**: `integration` and `master`. Today any branch's workflow job that names `environment: Production` can read this key.

Why not squash into master? A squash commit is never in integration's history. So every later release conflicts again and needs step 5 again. If you still want squash, set repo variable `RELEASE_MERGE_METHOD=squash` and redo step 5 after each release.

### Optional: a second click (off by default)

You asked for one click, so the merge needs no approval. If you ever want a confirm button, create a GitHub environment named `release-approval` with required reviewer Division6066. Then add `environment: release-approval` to the `pr-ready` job in release.yml (one line, config PR). GitHub then shows **Review deployments → Approve** after the gate is green. Don't put the reviewer on **Production**: Vercel also writes that environment, and the Convex job uses it.

### Settings it reads (names only)

| Name | Kind | Needed for | Exists (6 Oct 2026) |
|---|---|---|---|
| `FACTORY_BATCH_TOKEN` | repo secret | PR, code-review request, labels, merge; for `go` also Actions: Read and write (starts release.yml and preview-acceptance) | **no** |
| `FACTORY_PAUSED_ALL`, `FACTORY_PAUSED` | repo variables | `true` = no candidate check and `go` is refused | not checked |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | repo secret | Playwright on the protected preview | yes |
| `CONVEX_DEPLOY_KEY_LIVE` | secret on environment Production | Convex prod deploy (only when convex/ changed) | yes (set 6 Oct) |
| `RELEASE_REVIEWER` | repo variable, optional | `bugbot` (default) or `coderabbit`. Chooses the one review inside the release. Set `coderabbit` to use CodeRabbit instead of Cursor Bugbot. | not set (bugbot) |
| `RELEASE_MERGE_METHOD` | repo variable, optional | `merge` (default) or `squash` | not set (merge) |
| `RELEASE_PREVIEW_SPECS` | repo variable, optional | narrow the preview Playwright run | not set (whole suite) |
| `RELEASE_PREVIEW_URL` | repo variable, optional | fallback preview URL | not set (preview.tempoflow.dev) |
| `RELEASE_PRODUCTION_ENVIRONMENT` | repo variable, optional | Vercel's GitHub deployment environment | not set (Production) |
| `RELEASE_HEALTH_URL` | repo variable, optional | health URL | not set (www.tempoflow.dev/api/health) |

`deploy-live.yml` skips master pushes made by this workflow (commit trailer `Release-Workflow: release.yml`). That way one release never deploys twice.

## Hostinger standalone bundle (27 Nov, manual upload path)

> **Status (16 Dec):** written before Hostinger's Git auto-deploy of `release` (2026-12-15). Whether this manual bundle is still needed, and whether its "never point Hostinger at a git branch" rule still holds, is UNKNOWN (see "Open questions for Amit"). `NEXT_PUBLIC_CONVEX_URL` is still listed because `scripts/build-standalone.ts` requires it today; that is a code fact, not a Convex deploy step.


This does not deploy Tempo, and it does not change tempoflow.dev DNS. Scout or Grok Bot cut over only after a site is live. Do not push the tarball or `dist/hostinger` to any branch, and do not create a deploy branch.

Hostinger cannot install with Bun (docs checked 2026-11-27: package managers are npm, yarn, and pnpm). The repo stays on Bun. Bun builds a Next.js `output: "standalone"` folder, and Hostinger runs that folder as a Node.js app.

### Build

From the repo root, with Bun 1.3.9. Set the build-time names below first. The script prints names only, never values. It refuses to build if an e2e bypass name is `1`.

```bash
bun scripts/build-standalone.ts
```

That runs `bun run --filter=tempo-rhythm-web build` (the app's own build script) and writes:

- `dist/hostinger/` — the folder to upload
- `dist/hostinger.tgz` — the same folder as an archive

`server.js` at the folder root is the entry. When Next nests the real server under `apps/web/server.js` (monorepo tracing root), the root `server.js` starts that file and passes `PORT` through. `.next/static` and `public` sit next to the real server, not only at the folder root. Traced `node_modules` are included. `package.json` has `"start": "node server.js"` and `"engines": { "node": "24" }`.

### Upload

Hostinger docs (2026-11-27): Node 18, 20, 22 (default), and 24. Upload a `.zip`, `.tar`, `.tar.gz`, or `.tgz` (hPanel: Websites → Add Website → Node.js web app → Upload your files). Or use the API upload URL, then start a build.

Set the app like this. Do not use the Next.js preset.

| Field | Value |
|---|---|
| Application type | `other` |
| Node.js version | 24 (matches the local proof; 22 is Hostinger's default) |
| Entry file | `server.js` |
| Root directory | `hostinger` for the default tarball (its top folder). `/` if you upload the folder's contents instead of the archive. |
| Build command | empty |
| Output directory | empty (ignored for `other` when an entry file is set) |
| Package manager | leave npm; the bundle is already built |

The Next.js preset ignores the entry file and builds the repo itself with npm, yarn, or pnpm. That cannot install this repo. Do not point Hostinger at a git branch of this repo for that reason.

`PORT` is how Hostinger tells the process which port to bind. Next's standalone server reads it. Do not hardcode a port.

The bundle's root `package.json` has `"start": "node server.js"` and `"engines": { "node": "24" }`. It does not list the traced packages. Those files are already in `node_modules`.

### Env names

Build-time names are baked into the client bundle by `next build`. Set them in the environment of the Bun build, before `bun scripts/build-standalone.ts`. A placeholder local proof is not a production bundle. Runtime names are read by the Node process. Hostinger injects env at build and at runtime, but this upload has no Hostinger build, so build-time names must already be in the archive.

Build-time (`NEXT_PUBLIC_*`, required by the script):

- `NEXT_PUBLIC_CONVEX_URL`
- `NEXT_PUBLIC_DATA_BACKEND`
- `NEXT_PUBLIC_ENABLE_PASSKEYS`
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_INSFORGE_ANON_KEY`
- `NEXT_PUBLIC_INSFORGE_URL`
- `NEXT_PUBLIC_POLAR_MONTHLY_PRODUCT_ID`
- `NEXT_PUBLIC_POLAR_YEARLY_PRODUCT_ID`
- `NEXT_PUBLIC_PRIVACY_URL`
- `NEXT_PUBLIC_TERMS_URL`

Runtime (server only, names the web app reads):

- `POLAR_ACCESS_TOKEN`
- `POLAR_SUCCESS_URL`
- `WHOP_WEBHOOK_SECRET`
- `TEMPO_SURFACE` — set `app` for the full app. If unset and `VERCEL_ENV` is `production`, the surface is coming-soon and `/sign-in` is 404.
- `PORT` — Hostinger sets this. Do not set it yourself unless you are proving the bundle locally.

Never set on the bundle or on Hostinger:

- `TEMPO_E2E_AUTH_BYPASS`
- `NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS`
- `TEMPO_E2E_PUBLIC_CALENDAR`
- `CONVEX_DEPLOY_KEY`
- `VERCEL_ENV=production` (that selects the coming-soon surface)

### Not done

No Hostinger upload. No DNS change for tempoflow.dev. No production env values in this repo. Whether Hostinger's install step deletes a prebuilt `node_modules` when the build command is empty: UNKNOWN. The root `package.json` does not list those packages, so an install cannot restore them. Confirm that on the first real upload before relying on this bundle.

## Open questions for Amit (16 Dec 2026)

1. **Hostinger build path.** `docs/RELEASE.md` says Hostinger's Git auto-deploy builds `release`. The bundle section says Hostinger cannot install with Bun (npm, yarn and pnpm only, docs checked 2026-11-27) and must not be pointed at a git branch. How does the live build install this Bun repo today, and is the manual bundle retired?
2. **Legacy workflows.** `release.yml` and `release-go.yml` still open and merge an integration→`master` PR, and `deploy-live.yml` still carries a `legacy-vercel-convex` provider path next to `hostinger-insforge`. Retire them in a config PR, or keep them as a recovery path?
3. **Build-time names.** `scripts/build-standalone.ts` still requires `NEXT_PUBLIC_CONVEX_URL` and the Firebase public names. Drop them once the InsForge port is the only backend?
