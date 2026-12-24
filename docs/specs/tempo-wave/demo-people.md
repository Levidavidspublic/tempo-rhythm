# Demo people

One local script fills a throwaway Tempo database with three invented people, so a tester can sign in as someone new, someone busy, or an admin.

```
bun scripts/demo-people.ts --db postgres://postgres@127.0.0.1:55690/tempo_demo
bun scripts/demo-people.ts --db postgres://postgres@127.0.0.1:55690/tempo_demo --reset
```

## Safety

- The host must be `127.0.0.1`, `::1`, `localhost`, or a Unix socket path. Any other host exits 2 before a query.
- The database name must not look hosted (`insforge`, `supabase`, `neon`, and similar). A hosted-looking name exits 2 before a query.
- If any InsForge or hosting key variable is set, the script exits 2 and prints the name only.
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
- 15 `notes` with a heading and a checklist; page 1 links to page 2 in the body
- a full current week of `calendar_events` and `time_blocks` in UTC
- 5 `memories`, one corrected (`updated_at` after `created_at`)
- 3 `conversations` with `messages`
- 2 `harness_runs` with `harness_steps`

Skipped when missing: `note_links` (not in BASE). `note_blocks` is present and left empty; checklists live in the page body.

## Repeat runs

A second run without `--reset` changes nothing. `--reset` deletes only the three demo people's own content rows and remakes them. The three accounts stay. Other accounts stay. Direct deletes run as the session owner, because some child tables revoke DELETE from `project_admin` and a cascade from `auth.users` would fail.
