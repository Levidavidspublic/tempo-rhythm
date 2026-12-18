# Closed test site · Claude operator runbook

HOLD. This is a future API procedure. The draft authorizes no infrastructure change. Use Executor with the approved preview vault, one writer at a time. Never log credentials, their digests, cookies, mail, raw provider output or request bodies. Keep the two ledgers separate. Work on OmniAgent first, then Tempo.

| App | GitHub repo under Levidavidspublic | Vercel project | Zone | Only public host |
| --- | --- | --- | --- | --- |
| OmniAgent | omniagent | omniagent | omniagent1.dev | preview.omniagent1.dev |
| Tempo | tempo-rhythm | tempo-web | tempoflow.dev | preview.tempoflow.dev |

Use [Hostinger's published schema](https://developers.hostinger.com/openapi/openapi.json) with base H = `https://developers.hostinger.com/api/hosting/v1`. V = `https://api.vercel.com`. Append the verified preview team query `teamId` to **every** V call. Substitute URL-encoded path components. Stop on any unresolved identity, drift, non-success or missing restore source. Reconcile timeouts with GET before any retry.

## 1 · WALK and AWAY · preflight

1. After review and a separately authorized integration update, use GitHub `GET /repos/Levidavidspublic/{repo}/commits/integration`. Record the full approved SHA. Check the checks and review state, pending deploys, writers and Git hooks. Freeze changes. Never target apex, www, Pelican, Deer, a production order or a release build.
2. Save the verified [project domain](https://vercel.com/docs/rest-api/projects/get-a-project-domain) with `GET V/v9/projects/{project}/domains/{host}` and the [DNS records](https://vercel.com/docs/rest-api/dns/list-existing-dns-records) with `GET V/v5/domains/{zone}/records`. Follow pagination. Retain the branch, certificate identity, wildcard, prior answers, TTLs and record IDs. Expect a verified integration binding and no explicit preview address. Stop on conflicts or a delegated subzone.
3. Paginate `GET H/orders`, `GET H/websites`, `GET H/git/installations` and `GET H/git/installations/{uuid}/repositories`. Match order, customer, username, repo and installation. For each existing candidate let W = `H/accounts/{username}/websites/{domain}`, B = `W/nodejs/builds`. Snapshot `GET B`, `GET B/{uuid}`, `GET B/settings`, names only from `GET B/settings/env`, `GET W/git/auto-deployments/settings` and `GET W/ssl/status`. Require a recoverable closed build, scoped backup and complete preview vault set. Masked settings cannot restore a site.
4. Require the approved preview schema and functions, zero pending or divergent migrations, working RLS and grants, OTP policy and provider-side direct-access checks. Independent preview DBA approval is required for `scripts/test-site.sql`. It is deliberately outside migrations. On the verified preview only, the owner provisions its private singleton row with the independently confirmed project marker. Leave the maximum unset. Never seed live, reinitialize an existing ledger or reuse an admin credential as a browser credential. Test the public challenge, admin-only balance and reservation grants, duplicate ID rejection and two simultaneous final-cent reservations on a disposable isolated fixture. Exactly one may succeed. A denied or missing RPC blocks launch.

## 2 · AT then AWAY · isolated website

- Reuse OmniAgent Crow only if the API proves the exact public hostname already routes to the same isolated Node site and can retain the integration hook safely. The current public hosting schema has no documented Node temporary-domain rename. Never assume a DNS alias attaches a site. If unbound, obtain approval for the separate-site fallback. Tempo always needs its own new site.
- For a new website, first `POST H/domains/verify-ownership` with field `domain` for the public host. Require `is_accessible`. Stop for separate approval on a TXT challenge. Then `POST H/orders/{order_id}/onboardings` with `domain` set to that exact host and the empty headless type `headless_empty`. Do not change DNS yet. Poll `GET H/onboardings?domain={host}` every 10–15 seconds until completed. Confirm the new tuple in `GET H/websites`. Stop on capacity errors or unsupported Node hosting. Do not retry by repurposing another site. Derive W and B only from this verified tuple.
- Require an assigned hosting IP or explicit provider CDN target tied to that tuple through an authorized API. The public website and order list schemas do not supply a guaranteed target. If unavailable, record UNKNOWN and stop before DNS. Do not infer it from another hostname.

## 3 · AWAY · names only

Source the exact per-site settings privately from ROUTE.md §§3–6 and the preview vault. Keep build and runtime public inputs identical. Never import an environment file. Set the project marker from the independently pinned project in `apps/web/lib/test-site.ts`. Derive the two private SHA-256 comparisons separately from the verified vault fields, never from untrusted site settings. Bind the expected revision to GitHub. Start with the opening revision and all AI settings absent.

| Scope | Setting names |
| --- | --- |
| Both, build and runtime | NEXT_PUBLIC_TEST_SITE, NEXT_PUBLIC_DATA_BACKEND, NEXT_PUBLIC_INSFORGE_URL, NEXT_PUBLIC_INSFORGE_ANON_KEY |
| Both, server | TEST_SITE_REVISION, TEST_SITE_ANON_SHA256, TEST_SITE_ADMIN_SHA256, INSFORGE_API_KEY, BETA_ALLOWLIST_EMAILS |
| Host supplied | NODE_ENV, PORT, HOSTNAME |
| Tempo | TEMPO_SURFACE, TEMPO_PRODUCTION_HOSTS, NEXT_PUBLIC_ENABLE_PASSKEYS, NEXT_PUBLIC_PRIVACY_URL, NEXT_PUBLIC_TERMS_URL |
| OmniAgent | OMNI_PRODUCTION_HOSTS, OMNI_PRODUCTION_SURFACE, INSFORGE_BACKEND_URL, INSFORGE_APPROVED_ORIGIN, OMNI_DATA_STORE, NEXT_PUBLIC_INSFORGE_GOOGLE_ENABLED, OMNI_LAUNCH_ONLY, NEXT_PUBLIC_OMNI_LAUNCH_BUILD |
| Git generated only | TEMPO_BUILD_REVISION, OMNI_BUILD_REVISION |
| Later, separate admission | TEST_SITE_OPEN_REVISION |
| Later, separate AI approval | TEST_AI_ENABLED, TEST_AI_MAX_MICRO_USD |
| Tempo provider only | MISTRAL_API_KEY, TEMPO_AI_MODEL |
| OmniAgent provider only | AI_PROVIDER, CHAT_MODEL, TOGETHER_API_KEY |

Keep all legacy backends, payments, bypasses, OAuth returns, Vercel hints, analytics, alternate inference lanes and mail credentials absent. Use the single approved test address only, preserving its plus suffix. Never update a shared roster.

## 4 · AT then AWAY · build and start

1. `PUT B/settings/env` sends the full `env_vars` array of `key` and `value` fields via secure references. This replaces the complete set and restarts the running process. Never give an old unlocked artifact new credentials. Use only a new empty site or a verified closed build. Compare returned names privately.
2. `PUT B/settings` with the full recipe below. `POST B` must repeat the recipe and add `source_type` for Git with `source_options` fields `owner`, `repository`, `branch` and `installation_uuid` from preflight. The only source branch is integration. Hostinger clones its head. Immediately recheck the GitHub SHA.

| Build field | Tempo | OmniAgent |
| --- | --- | --- |
| node_version / runtime / app_type | 24 / node / next | 24 / node / next |
| root_directory | ./ | ./ |
| package_manager | bun, require 1.3.9 | pnpm, require 10.26.2 |
| build_script | build:hostinger | build:hostinger |
| output_directory | apps/web/.next | apps/web/.next |

3. Omit `entry_file` for managed Next. Poll `GET B/{uuid}` until `state` is completed. Require `options.source_options.commit.hash` equal to the full approved head. Verify the frozen install, versions and trace output privately via `GET B/{uuid}/logs`. A failed job may leave the old build running. Managed Next starts on successful deploy. If needed, `POST W/nodejs/server/restart` with no body, then verify the serving revision. Restart alone cannot pick up changed build inputs.
4. No opening flag yet. Require 503 from sign-in, an existing session, an AI request without credentials and any temporary alias. Verify the candidate using the final Host and SNI with a trusted certificate and controlled origin resolution if available. Otherwise remain closed through DNS and certificate issuance.

## 5 · AT then AWAY · DNS, proof and opening

1. Recheck the DNS snapshot. [Create](https://vercel.com/docs/rest-api/dns/create-a-dns-record) only the preview override using `POST V/v2/domains/{zone}/records`. Body fields are `name` (preview), `type` (A), `value` (the approved assigned IPv4) and `ttl` (60 if supported). Use CNAME instead only when explicitly assigned. Save the new record ID. Stop on a project-domain conflict. Preserve the existing Vercel binding, wildcard and all other labels.
2. Check both authoritative servers and independent recursors for A, AAAA, CNAME and HTTPS. Wait through the previous TTL. Poll `GET W/ssl/status`. Only if no certificate is installed or being issued, request `POST W/ssl/setup` once. Require active, valid SAN, chain, SNI and expiry. Reject warning bypasses, wrong hosts, unexpected redirects and stale answers.
3. Run the independent Node 24 checker from ROUTE.md §6 with the SHA from GitHub. Use `node check-preview.mjs omni <SHA>` and `node check-preview.mjs tempo <SHA>` outside the repositories. Expect PASS for each. It sends a fresh UUID v4 to `GET /api/health?previewProof={uuid}`. Require 200 JSON, no-store, exact revision, host, service, invite surface, backend, both enforcement flags and all four pinned origin hashes and challenge answers. Omni also requires matching revision and digest headers. Wrong evidence or 503 means HOLD. The probe grants no access. Inspect the built browser assets and actual destinations without sending credentials.
4. Only after both sites pass and Amit authorizes admission, supply the opening revision from that approved SHA via the full environment replacement. Repeat build and proof for any baked change. Recheck after every restart. Require sign-in 200, unsigned protected pages redirected locally to sign-in, no unauthorized data or model dispatch, and a denied removed user on refresh and in an open tab. Confirm denial on the alternate Omni chat path. Use offline fixtures for OTP denials. Account creation, emailed codes and paid prompts each require explicit approval.
5. For AI, obtain independent provider enforcement of the lifetime $2.50 per site without overage or recharge. Approve the exact model in `lib/test-budget.ts` and verify the worst per-call charge including templating, 16 KiB serialized request, 512 output tokens, reasoning, fixed charges and rounding. Provision that upper bound in integer micro-USD in the ledger and the matching server setting. Only then enable the switch and credential. Each dispatch holds its full maximum permanently, including timeouts and both Omni classifiers. Unverified pricing means stay off. Check debit and remaining balance after one authorized prompt per app. Tempo exposes text-only `POST /api/beta/coach` with JSON `message` and optional `dial`. Screen integration is separate.

## 6 · AWAY containment and AT rollback

Immediately remove opening and inference settings via the complete approved closed set. Isolate the site if restart or identity cannot be verified. Confirm denied requests across aliases. Preserve holds and audit records. Never repair an unverified database. With rollback approval, restore the saved preview-only closed artifact and matching settings or leave the candidate closed. Never rebuild a moving branch and call it a rollback. Restore the saved Vercel integration binding first if needed. If the original was wildcard-only, verify the newly created ID still matches and obtain explicit withdrawal approval before [removing only that override](https://vercel.com/docs/rest-api/dns/delete-a-dns-record) via `DELETE V/v2/domains/{zone}/records/{recordId}`. Recheck authoritative and cached answers, TLS and the old closed site. Do not delete the website or ledger.
