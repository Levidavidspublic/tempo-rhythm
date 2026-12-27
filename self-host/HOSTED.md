# Moving from local Compose to separate services

Railway planning notes, untested. The local launcher is the reference.
Importing [compose.yml](compose.yml) stages a layout. It cannot run the launcher,
create its settings, copy host files, or reproduce a shared network namespace.

## 1. Prepare private services

Use [private DNS](https://docs.railway.com/networking/private-networking) such as
`postgres.railway.internal` in place of each Compose service name.
Keep database, mail, timer and function endpoints private. Map these
[runtime volumes](https://docs.railway.com/volumes) before the first start.

| Service | Image or build and private port | Files and persistent mounts |
| --- | --- | --- |
| postgres | ghcr.io/insforge/postgres:v15.13.4, 5432 | postgres-data at /var/lib/postgresql/data. Package insforge-init files at the three paths in Compose. |
| postgrest | postgrest/postgrest:v12.2.12, 3000 | None |
| mail | python:3.12-alpine, 2525 | Package mail.py at /mail.py. Mail stays in memory. |
| insforge | ghcr.io/insforge/insforge-oss pinned by digest in Compose, 7130 | storage-data at /insforge-storage and insforge-logs at /insforge-logs |
| deno | denoland/deno:alpine-2.0.6, 7133 | Package functions at /app/functions. Mount deno-cache at /deno-dir. |
| web | self-host/Dockerfile.web from repository root, 3000 | None |
| jobs | Dockerfile.jobs from self-host, no listener | None |
| caddy | caddy:2.10.2, local ports 8443 and 8444 | caddy-data at /data, caddy-config at /config. Local Caddyfile and certificates require replacement for hosted HTTPS. |

Local backup also mounts storage-data at /uploads in postgres. Plan separate
storage snapshots on hosted services. The Compose backup commands only run locally.

## 2. Supply settings

Use service variables and private references. Follow the environment blocks in
Compose for each service. Keep the same settings across restarts.

- Share POSTGRES_USER, POSTGRES_DB and POSTGRES_PASSWORD with database clients.
  Update POSTGRES_HOST, DATABASE_URL, PGRST_DB_URI, POSTGREST_BASE_URL and
  DENO_RUNTIME_URL for private DNS. Keep PGDATA and the Postgres command.
- Set JWT_SECRET, PGRST_JWT_SECRET, ENCRYPTION_KEY, ROOT_ADMIN_USERNAME,
  ROOT_ADMIN_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD and SMTP_PASSWORD as mapped.
- Share TEMPO_OWNER_EMAIL with mail and jobs. Share TEMPO_CRON_SECRET between jobs
  and web. Set BYOK_ENCRYPTION_KEY on web using 32 bytes encoded as base64.
- Map ACCESS_API_KEY to INSFORGE_API_KEY and ACCESS_ANON_KEY to
  NEXT_PUBLIC_INSFORGE_ANON_KEY. Match API_BASE_URL to NEXT_PUBLIC_INSFORGE_URL.
  Only public build arguments belong in the web build.

## 3. Bootstrap before use

1. Start postgres with the init scripts. Wait for readiness. Start postgrest,
   mail and InsForge. Keep the service commands and health checks from Compose.
2. Reproduce the database block of [start](start) against the private database.
   Apply insforge/migrations in order as project_admin. Keep self_host.migrations.
   Reload PostgREST. Configure email.config with the private mail hostname and
   run bootstrap.mjs inside InsForge. Start Deno.
3. Provide browser-trusted HTTPS for web and InsForge. The API URL must also work
   from web. Replace local certificate mounts and the shared Caddy namespace.
   Route web traffic to web.railway.internal:3000 and API traffic to
   insforge.railway.internal:7130. Adapt jobs.sh to use those private services.
4. Select [RAILWAY_DOCKERFILE_PATH](https://docs.railway.com/builds/dockerfiles)
   per build. railway.json covers web alone. Supply NEXT_PUBLIC_CONVEX_URL,
   NEXT_PUBLIC_DATA_BACKEND, NEXT_PUBLIC_INSFORGE_URL and NEXT_PUBLIC_INSFORGE_ANON_KEY
   at build and runtime. Rebuild when they change. Use the self-host TEMPO_SURFACE
   and InsForge backend. Start jobs after web is healthy.
5. Use a private terminal inside mail for the operator reader (`python /mail.py read`).
   Check owner sign-in, closed sign-up and recovery before relying on this setup.
