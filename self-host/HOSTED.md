# What tempoflow.dev gets from its hosted service

A person's own server does not have these. Each line is replaced in this folder with the smallest thing that works. The web app is unchanged.

| Hosted service | What the live site gets | Replacement here |
|---|---|---|
| Hostinger app hosting | Builds and serves the Next.js app from branch `release` | `web` service, same standalone build |
| Hosted InsForge project | Postgres, Auth, keys, REST | InsForge OSS images: postgres, postgrest, insforge, deno |
| Hosted Auth email | Sends the sign-in code | Local mail sink. The code is written to the `mail` log |
| Hostinger / Vercel env | Injects public URLs and keys at build | `start` makes secrets on first start and builds with the local anon key |
| TLS and public HTTPS | Host certificates | Caddy with a local certificate. The web app refuses a non-https InsForge URL |
| Tick scheduler | Calls `POST /api/flow/tick` every minute | `jobs` service posts that same route |
| Beta allowlist and manual approval | Amit approves testers | First sign-up is approved as owner, then sign-up is closed |
| Built-in DeepInfra key | Host pays for the model | Left unset. The person adds their own key in the app |
| PostHog, Polar, Whop, Firebase waitlist | Hosted leftovers | Left unset. Nothing calls home |
| InsForge telemetry | Cloud default | `INSFORGE_TELEMETRY_DISABLED=1` |

## For the lead (apps/web, not changed here)

- `NEXT_PUBLIC_INSFORGE_URL` must be https. A plain http local URL is refused in `apps/web/lib/access/db.ts`, `server-session.ts`, the refresh route, waitlist, and beta-admission.
- Auth cookies use `secure: true`, so sign-in needs HTTPS in the browser.
- New accounts start `approval_status = pending`. The live product waits for approval. Self-host approves the first account from outside the web app.
- `TEMPO_SURFACE=app` is required so the full product is served. `invite-beta` without `BETA_ALLOWLIST_EMAILS` falls back to launch-only.
- Build still wants `NEXT_PUBLIC_CONVEX_URL`. Self-host sets a placeholder. The product data path is InsForge.
- InsForge will not send a sign-in code until SMTP is configured. Self-host writes a local mail sink into `email.config` after first boot. The web app is unchanged.
- `apps/web/next.config.ts` lists `@tempo/mock-data`, and that package is missing from this checkout. The self-host web image adds an empty stub so the same app can build. The lead should restore the package or drop it from `transpilePackages`.
- After the email code is accepted, `apps/web/proxy.ts` still asks for a paired Convex session and `account_gate.legacy_convex_id`. A new self-host account has no Convex id, so `/today` stays closed. Self-host cannot change `apps/web`. The lead needs InsForge-only entry.
- The web image build needs `apps/mobile/scripts` for the workspace postinstall, `tests/` for TypeScript, and Node 22 to run `next build`. Those copies stay inside the self-host Dockerfile.
