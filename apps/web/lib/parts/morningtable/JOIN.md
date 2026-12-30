# Joining Morning Table

Paths start at `apps/web`. Apply `insforge/migrations/20270101031100_morningtable.sql`
then `insforge/migrations/20270103120000_morningtable-links.sql` from the
repository root after the existing migrations. Keep both switches off
until the deck and all gates are in place.

Keep the main line’s `insforge/migrations.sha256` and its format. After copying
the migration, run `bun scripts/migration-history.ts --add` from the repository
root and verify the new entry for `20270103120000_morningtable-links.sql`.
Do not replace the main line’s history with this branch’s checksum file.

## Character input

In `app/api/flow/morningtable/route.ts`, replace `const characters: Deck = [];`
inside POST. This assumes the join exports the real ordered array as
`characters` from `@/lib/characters`. That module is absent on T1.

```ts
const characters: Deck = (await import("@/lib/characters")).characters;
```

## Server access

In `lib/surface.ts`, insert before `"/api/rooms",` in BETA_API_POSTS.

```ts
...(process.env.NEXT_PUBLIC_TEMPO_PART_MORNINGTABLE === "1" &&
    process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK === "1" ? ["/api/flow/morningtable"] : []),
```

In `proxy.ts`, immediately after `const access = betaAccess(identity);` in betaProxy.

```ts
if (pathname === "/api/flow/morningtable" &&
    (method !== "POST" || access !== "approved" || isAgent(identity) ||
     headers.has("authorization") ||
     process.env.NEXT_PUBLIC_TEMPO_PART_MORNINGTABLE !== "1" ||
     process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK !== "1"))
  return new NextResponse(null, { status: 404 });
```

## Today

In `components/flow/routes.ts`, before `export const routes`.

```ts
export const morningTableOn =
  process.env.NEXT_PUBLIC_TEMPO_PART_MORNINGTABLE === "1" &&
  process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK === "1";
```

In `components/flow/registry.tsx`, before the Rooms function and its comment.
Reuse the lazy import if already present.

```tsx
import { lazy } from "react";
import { morningTableOn } from "./routes";
export const MorningTable = morningTableOn
  ? lazy(() => import("../parts/morningtable/MorningTable"))
  : null;
```

In `components/flow/App.tsx`, add MorningTable to the registry import.

```tsx
import { Content, MorningTable } from "./registry";
```

Replace the Workspace fieldset's `<Content screen={screen} />` with this fragment.
Keep any other joined siblings in the fragment.

```tsx
<>
  {screen === "today" && !mock && MorningTable && (
    <Suspense fallback={<output>Loading…</output>}>
      <MorningTable openTask={(id) => go("tasks", id)} />
    </Suspense>
  )}
  <Content screen={screen} />
</>
```

No additions to catalog.ts, Table Talk, the rooms engine, mobile or Convex.

## Account deletion

In `insforge/tests/person-gone.sql`, inside the loop for each u, after the
Table Talk seed in its CONTRACT.md and before the plan_links block, add this line.

```sql
insert into public.morning_tables(person,local_day,body) values(u,current_date,'{"id":"morning","state":"open","members":[1,2,3],"turns":6,"cents":25,"count":0,"used":0}');
```
