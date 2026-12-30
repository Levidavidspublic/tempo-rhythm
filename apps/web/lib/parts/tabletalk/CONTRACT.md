# Table talk

POST JSON to `/api/flow/tabletalk` with `x-tempo-session: 1`. Only the approved
person can use this door. Missing rooms and denied access return an empty 404.

* `list` returns rooms, names and earlier talks. `open` takes a fresh UUID id,
  room, topic, 2–6 different member IDs, turns (2–24, default 12), cents
  (1–25, default 25) and optional history lengths in seating order (0–6,
  default 6, outside 0). Reopening the same id cannot reset a talk.
* `read` takes id. `next`, `write`, `pause`, `resume` and `end` take id and revision.
  End wins across revisions. Pause survives an intervening write. Only opening
  or speaking needs the original memberships. Help comes first and ends the talk.
* A write carries text, a stable messageId UUID for retries and optional
  nextMemberId. Selection wins, then a single exact @handle, then longest
  silent in seating order. Only older clients without messageId may use
  a leading name and comma. An agent can ask another seated member only
  through nextMemberId on an ask. Free text carries no authority.
* Each checked message has speaker, text, turn and kind (speak, ask, agree,
  disagree or pass). A pass counts. Personal words cost no turn. Ending keeps
  the transcript and a short recap with differences. Each model sees its own
  view and bounded shared words. Private stores and tools are absent.
  Proposed pages wait in the existing review card.
* Postgres compares revisions. One claim covers one provider attempt. A
  released hold costs zero. An uncertain timeout keeps its single reservation.
  Interruptions abort and invalidate calls. The screen displays whole checked
  messages as they arrive.

## Joining lines

Paths below start at `apps/web` except the SQL test. Use the existing Rooms
screen and its Flow context. No new route, catalogue entry or room logic.

**lib/surface.ts** — inside the array for BETA_API_POSTS, before `"/api/rooms",`

```ts
...(process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK === "1" ? ["/api/flow/tabletalk"] : []),
```

**proxy.ts** — in betaProxy, immediately after `const access = betaAccess(identity);`
and before the unapproved response.

```ts
if (pathname === "/api/flow/tabletalk" &&
    (process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK !== "1" || method !== "POST" ||
     access !== "approved" || isAgent(identity) || headers.has("authorization")))
  return new NextResponse(null, { status: 404 });
```

**components/flow/routes.ts** — immediately before `export const routes`.

```ts
export const tableTalkOn = process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK === "1";
```

**components/flow/registry.tsx** — at module scope before `function Rooms()`.

```tsx
import { lazy } from "react";
import { tableTalkOn } from "./routes";
export const TableTalk = tableTalkOn ? lazy(() => import("../parts/tabletalk/TableTalk")) : null;
```

**components/flow/App.tsx** — replace the Content import and then the single
`<Content screen={screen} />` inside the Workspace fieldset, respectively.

```tsx
import { Content, TableTalk } from "./registry";
```

```tsx
<>
  <Content screen={screen} />
  {screen === "rooms" && !mock && TableTalk && (
    <Suspense fallback={<output>Loading…</output>}><TableTalk /></Suspense>
  )}
</>
```

**lib/server/ops/dashboard-a2a.ts** — in message, after the JSON.parse try/catch
and before `const body = send.safeParse(value).data;`. Keep the existing
credential, protocol and size checks above this block.

```ts
if (process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK === "1") {
  const { guestMessage } = await import("./parts/tabletalk");
  const response = await guestMessage(h, value, db);
  if (response) return response;
}
```

**Outside grant** — only on an explicit request from the person. In
`lib/server/ops/parts/tabletalk.ts`, replace the command parse just after the
approved identity check. The client requests `{op:"invite",id,member}` for a
selected outside member. Show the returned token only once to the person.
The issuer creates fresh A2A material. Only its hash, prefix and
`TT:<member>:<talk>` label go to storage. No dashboard permission is granted.

```ts
const raw = JSON.parse((await readBodyLimited(request, 16000)) ?? "");
if (raw?.op === "invite") {
  const { z } = await import("zod");
  const { id, member } = z.strictObject({
    op: z.literal("invite"), id: z.uuid(), member: z.uuid()
  }).parse(raw);
  const u = who.user.id;
  const { talk } = await talkStore(u, db, "outside").port.read(id);
  if (talk.state !== "open" || !talk.members.some(m => m.external && m.id === member))
    return missing();
  const { issueDashboardToken } = await import("../dashboard-a2a");
  const { token, hash, prefix } = await issueDashboardToken();
  const name = `TT:${member}:${id}`;
  const made = await db("connect_tokens", { u, op: "create", a: { name, hash, prefix } });
  if (made.error || made.full || !Array.isArray(made.tokens)) return missing();
  return reply({ token });
}
const c = command.parse(raw);
```

Use the existing A2A message address with contextId equal to the talk UUID,
metadata.revision, role ROLE_USER, messageId and one text part. Only the
current outside speaker can use it. The reply contains no history.

**insforge/tests/person-gone.sql** — inside the loop for each u, immediately
after the life_rooms block and before the plan_links block. This seeds both sides
of the existing cascade comparison.

```sql
if to_regclass('public.table_talks') is not null then
  insert into public.room_agents(user_id,room_id,handle,display_name,kind)
    values(u,space_id,'elm','Elm','builtin');
  insert into public.table_talks(person,id,body)
    select u,space_id,jsonb_build_object('id',space_id,'room',space_id,
      'topic','Trees','turns',12,'count',0,'cents',25,'used',0,
      'state','open','control',0,'history',jsonb_build_array(6,6),
      'messages','[]'::jsonb,'members',jsonb_agg(jsonb_build_object(
        'id',m.id,'name',m.display_name,'handle',m.handle,
        'external',false,'version',m.version) order by m.handle))
    from public.room_agents m where m.user_id=u and m.room_id=space_id
      and m.handle in ('scribe','elm');
end if;
```
