# Demo people

One local script fills a throwaway Tempo database with three invented people, so a tester can sign in as someone new, someone busy, or an admin.

```
bun scripts/demo-people.ts --db postgres://postgres@127.0.0.1:55690/tempo_demo
bun scripts/demo-people.ts --db postgres://postgres@127.0.0.1:55690/tempo_demo --reset
```

## Safety

- The host must resolve to `127.0.0.1` or `::1`, or be a Unix socket path whose socket file exists. `localhost` is resolved and every address is checked. Any other name exits 2 before a query.
- `PGHOST`, `PGHOSTADDR`, `PGPORT`, `PGSERVICE`, `PGSERVICEFILE`, and a Postgres service file cannot change where the script connects. If one of those is set, or the socket file is missing, the script exits 2.
- After connecting, `inet_server_addr()` must be null (Unix socket) or a loopback address. Any other value exits 2.
- The database name must not look hosted (`insforge`, `supabase`, `neon`, and similar). A hosted-looking name exits 2 before a query.
- If any key variable this repo uses is set, the script exits 2 and prints the name only. Names come from `factory/SLOTS.md` Secrets, the `.env.example` files, and `process.env` names in the code for InsForge, hosting, AI providers, Convex, Vercel, and Hostinger.
- Writes run as `project_admin` (`SET ROLE`), in one transaction, the same way local migrations run.

## The three people

Addresses are invented and end in `@example.invalid`.

| Person | Address | Gate |
|---|---|---|
| new | `demo-new@example.invalid` | approved, role user, no other rows |
| busy | `demo-busy@example.invalid` | approved, role user, filled day |
| admin | `demo-admin@example.invalid` | approved, role admin, no other rows |

Accounts follow the link seed: insert `auth.users`, then update `public.account_gate`. Profiles created by the sign-up trigger are removed, as the link does.

## Busy rows (BASE tables)

Filled when the table exists:

- 40 `tasks`: some done, some with `due_at`, some without, some with `do_on` today
- 15 `notes` with a heading and a checklist; page 1 links to page 2 as `[[Busy page 2]]`, the form the pages editor saves and the app opens
- a full current week of `calendar_events` and `time_blocks` in UTC
- 5 `memories`, one corrected (`updated_at` after `created_at`)
- 3 `conversations` with `messages`
- 2 `harness_runs` with `harness_steps`

Skipped when missing: `note_links` (not in BASE). `note_blocks` is present and left empty; checklists live in the page body.

## Repeat runs

The three people are found by their fixed addresses each time. A missing person is made; the others are reused. Busy rows are keyed by title, content, or goal, so a run with one or two people missing makes no second copy. A second run without `--reset` changes nothing. `--reset` deletes only the three demo people's own content rows and remakes them. The three accounts stay. Other accounts stay. Direct deletes run as the session owner, because some child tables revoke DELETE from `project_admin` and a cascade from `auth.users` would fail.
