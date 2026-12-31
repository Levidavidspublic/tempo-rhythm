import { describe, expect, test } from "bun:test";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { createTempoBackend } from "../../packages/utils/src/tempo-backend";

const owner = "10000000-0000-4000-8000-000000000001";
const friend = "10000000-0000-4000-8000-000000000002";
const third = "10000000-0000-4000-8000-000000000003";
const note = "20000000-0000-4000-8000-000000000001";
const absent = "20000000-0000-4000-8000-000000000099";

// Supply raw SDK results without filtering them. TempoBackend makes the access decisions.
function notesAs(actor: string, rows: unknown[]) {
  const user = { id: actor, email: "reader@example.invalid", emailVerified: true };
  const tables: Record<string, unknown[]> = {
    account_gate: [{
      user_id: actor, email: user.email, approval_status: "approved", role: "user",
      is_active: true, deleted_at: null, user_type: "free",
    }],
    profiles: [{ user_id: actor, name: null, full_name: null, onboarded_at: 1 }],
    notes: rows,
  };
  const unused = () => { throw new Error("Unexpected SDK call"); };
  return createTempoBackend({
    auth: {
      getCurrentUser: async () => ({ data: { user }, error: null }),
      signInWithOtp: unused, verifyOtp: unused, signOut: unused,
    },
    database: {
      rpc: unused,
      from(table) {
        const result = Promise.resolve({ data: tables[table], error: null });
        const chain = () => query;
        const query = Object.assign(result, {
          select: chain, eq: chain, is: chain, order: chain, limit: chain,
        });
        return query;
      },
    },
  });
}

describe("TempoBackend private notes", () => {
  const row = {
    id: note, user_id: owner, created_at: 1, updated_at: 2, deleted_at: null,
    title: "Observatory", body: "Blue moon", page_type: "journal",
  };

  test("a journal row is readable by its owner and rejected in another account's results", async () => {
    expect(await notesAs(owner, [row]).list(owner, "notes")).toMatchObject([
      { _id: note, body: row.body, pageType: "journal" },
    ]);
    for (const actor of [friend, third]) {
      await expect(notesAs(actor, [row]).list(actor, "notes")).rejects.toEqual({
        code: "validation", retryable: false,
      });
    }
  });

  test("another account cannot list or change the owner's notes, including by id", async () => {
    const denied = { code: "forbidden", retryable: false };
    for (const actor of [friend, third]) {
      const api = notesAs(actor, [row]);
      await expect(api.list(owner, "notes")).rejects.toEqual(denied);
      for (const id of [note, absent]) {
        await expect(api.update(owner, "notes", id, { body: "New text" })).rejects.toEqual(denied);
      }
    }
  });
});

// Proposed expiry is exclusive. The owner's chosen date is the first day without access.
// Fixed instants keep the grant expectations independent of the calendar implementation.
const edges = [
  { zone: "Pacific/Kiritimati", day: "2028-01-01", before: "2027-12-31", utc: "2027-12-31T10:00Z" },
  { zone: "America/New_York", day: "2028-03-13", before: "2028-03-12", utc: "2028-03-13T04:00Z" },
  { zone: "America/New_York", day: "2028-11-06", before: "2028-11-05", utc: "2028-11-06T05:00Z" },
];
for (const { zone, day, before, utc } of edges) {
  test(`Flow calendar starts ${day} in ${zone} at the expected instant`, () => {
    const cal = calendar(zone);
    const edge = Date.parse(utc);
    expect(cal.startOfDay(day)).toBe(edge);
    expect(cal.date(edge - 1)).toBe(before);
    expect(cal.date(edge)).toBe(day);
  });
}

// Proposed contract for PEOPLE-01 and GAME-02. Actor arguments represent authenticated
// sessions. The clock and seed items belong to the test harness, never to a request.
type Expiry = { day: string; zone: string };
type Item = { id: string; kind: "task" | "list" | "journal" | "talk"; text: string };
type StoredItem = Item & { parent?: string };
interface SharingGrants {
  offer(from: string, to: string, item: string, expires: Expiry): string;
  answer(actor: string, invitation: string, yes: boolean): void;
  list(viewer: string, from: string): Item[];
  read(viewer: string, from: string, id: string): Item | null;
  edit(actor: string, from: string, id: string, text: string): boolean;
  views(actor: string, id: string): { viewer: string; at: number }[];
  stop(actor: string, grant: string): void;
  block(actor: string, other: string): void;
  invite(members: string[]): string | null;
  visit(actor: string, journey: string): void;
  journey(actor: string, journey: string): { steps: number; present: string[] } | null;
  leave(actor: string, journey: string): void;
}

const group: Item = { id: "sky", kind: "list", text: "Sky" };
const chosen: Item = { id: "map", kind: "task", text: "Draw a map" };
const hidden: Item = { id: "stars", kind: "task", text: "Count stars" };
const journal: Item = { id: note, kind: "journal", text: "Evening" };
const talk: Item = { id: "chat", kind: "talk", text: "Orbit" };
const start = Date.parse("2027-12-01T12:00Z");
const expiry = { day: "2028-01-01", zone: "UTC" };

// Replace this declaration with the real factory and switch test.todo to test together.
declare function createSharingGrants(owner: string, items: StoredItem[], now: () => number): SharingGrants;
function pending(name: string, check: (api: SharingGrants, setTime: (ms: number) => void) => void) {
  test.todo(`SharingGrants (missing): ${name}`, () => {
    let now = start;
    // The parent is private even when a child is visible.
    const children = [chosen, hidden, journal, talk].map(item => ({ ...item, parent: group.id }));
    const items = [{ ...group }, ...children];
    check(createSharingGrants(owner, items, () => now), (ms) => { now = ms; });
  });
}

function share(api: SharingGrants, item = chosen, until = expiry) {
  const grant = api.offer(owner, friend, item.id, until);
  api.answer(friend, grant, true);
  return grant;
}

function noAccess(api: SharingGrants, viewer: string) {
  expect(api.list(viewer, owner)).toStrictEqual([]);
  expect(api.read(viewer, owner, chosen.id)).toBeNull();
  expect(api.read(viewer, owner, absent)).toBeNull();
}

pending("nothing is visible before an offer, while waiting or after a no", (api) => {
  noAccess(api, friend);
  const grant = api.offer(owner, friend, chosen.id, expiry);
  noAccess(api, friend);
  api.answer(friend, grant, false);
  noAccess(api, friend);
});

pending("yes reveals just the selected item and hidden reads match missing reads", (api) => {
  share(api);
  expect(api.list(friend, owner)).toStrictEqual([chosen]);
  expect(api.read(friend, owner, chosen.id)).toStrictEqual(chosen);
  expect(api.read(friend, owner, absent)).toBeNull();
  expect(api.edit(friend, owner, absent, "Changed")).toBe(false);
  for (const item of [hidden, group, journal, talk]) {
    expect(api.read(friend, owner, item.id)).toBeNull();
    expect(api.edit(friend, owner, item.id, "Changed")).toBe(false);
    expect(api.views(friend, item.id)).toStrictEqual([]);
  }
  noAccess(api, third);
});

pending("sharing a list does not grant its journal or talks", (api) => {
  share(api, group);
  expect(api.list(friend, owner)).toStrictEqual([group]);
  for (const item of [journal, talk]) expect(api.read(friend, owner, item.id)).toBeNull();
});

pending("the reader cannot edit and only successful looks appear in the owner's history", (api) => {
  share(api);
  expect(api.views(owner, chosen.id)).toStrictEqual([]);
  expect(api.read(third, owner, chosen.id)).toBeNull();
  expect(api.edit(friend, owner, chosen.id, "Changed")).toBe(false);
  expect(api.read(friend, owner, chosen.id)).toStrictEqual(chosen);
  expect(api.views(owner, chosen.id)).toStrictEqual([{ viewer: friend, at: start }]);
  expect(api.views(third, chosen.id)).toStrictEqual([]);
});

for (const { zone, day, utc } of edges) {
  pending(`access ends exactly at the start of ${day} in ${zone}`, (api, setTime) => {
    share(api, chosen, { day, zone });
    const edge = Date.parse(utc);
    setTime(edge - 1);
    expect(api.read(friend, owner, chosen.id)).toStrictEqual(chosen);
    setTime(edge);
    noAccess(api, friend);
    setTime(edge + 1);
    noAccess(api, friend);
  });
}

pending("one stop removes just that grant immediately", (api) => {
  const first = share(api);
  share(api, hidden);
  expect(api.read(friend, owner, chosen.id)).toStrictEqual(chosen);
  api.stop(owner, first);
  expect(api.read(friend, owner, chosen.id)).toBeNull();
  expect(api.list(friend, owner)).toStrictEqual([hidden]);
});

pending("one block ends every active grant immediately", (api) => {
  share(api);
  share(api, hidden);
  expect(api.list(friend, owner)).toHaveLength(2);
  api.block(owner, friend);
  noAccess(api, friend);
  expect(api.read(friend, owner, hidden.id)).toBeNull();
});

function invite(api: SharingGrants, members: string[]) {
  const id = api.invite(members);
  if (id === null) throw new Error("Expected a journey invitation");
  return id;
}

pending("a journey stays private if one person declines", (api) => {
  const id = invite(api, [owner, friend, third]);
  api.answer(owner, id, true);
  api.answer(friend, id, false);
  api.answer(third, id, true);
  for (const viewer of [owner, friend, third]) expect(api.journey(viewer, id)).toBeNull();
});

pending("journeys require two to four distinct people", (api) => {
  expect(api.invite([owner])).toBeNull();
  expect(api.invite([owner, owner])).toBeNull();
  expect(api.invite([owner, friend, third, "fourth", "fifth"])).toBeNull();
});

for (const members of [[owner, friend], [owner, friend, third], [owner, friend, third, "fourth"]]) {
  pending(`all ${members.length} must say yes before sharing progress and attendance only`, (api) => {
    const id = invite(api, members);
    for (const member of members) {
      for (const viewer of members) expect(api.journey(viewer, id)).toBeNull();
      api.answer(member, id, true);
    }
    api.visit(owner, id);
    for (const member of members) {
      expect(api.journey(member, id)).toStrictEqual({ steps: 1, present: [owner] });
    }
    noAccess(api, friend);
    if (!members.includes(third)) {
      expect(api.journey(third, id)).toBeNull();
      expect(api.journey(third, absent)).toBeNull();
    }
  });
}

for (const action of ["leave", "block"] as const) {
  pending(`one ${action} ends a two-person journey on both sides immediately`, (api) => {
    const id = invite(api, [owner, friend]);
    api.answer(owner, id, true);
    api.answer(friend, id, true);
    api.visit(friend, id);
    for (const viewer of [owner, friend]) {
      expect(api.journey(viewer, id)).toStrictEqual({ steps: 1, present: [friend] });
    }
    if (action === "leave") api.leave(friend, id);
    else api.block(friend, owner);
    for (const viewer of [owner, friend]) expect(api.journey(viewer, id)).toBeNull();
  });
}
