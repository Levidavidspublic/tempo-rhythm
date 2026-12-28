import { expect, test } from 'bun:test';
import {
  accepted,
  candidates,
  crisis,
  elapsed,
  proposal,
  sorted,
} from './actions';
import { OwnerClient, type Undo } from './client';
import {
  addInline,
  expand,
  parseTempoBlocks,
  toggleInline,
  visible,
} from './content';
import {
  clock,
  intersects,
  isoWeek,
  mondayOf,
  shift,
  weekStart,
} from './dates';
import { practice } from './practice';
import { fail, uuid } from './types';

async function owner(now = Date.now) {
  const adapter = practice(now);
  const uid = (await adapter.account()).user.id;
  const undo: Undo[] = [];
  const client = new OwnerClient(
    adapter.data,
    uid,
    () => {},
    (u) => undo.push(u)
  );
  return { client, adapter, uid, undo };
}
test('three lines become two in display order, retries keep UUIDs, tick and archive undo restore the row', async () => {
  const { client, undo } = await owner();
  const draft = proposal('A\nמשימה\nC');
  draft[0].title = 'A edited';
  draft[1].decision = 'drop';
  const rows = accepted(draft, 123);
  expect(await client.plan(rows)).toEqual([draft[0].id, draft[2].id]);
  await client.plan(rows);
  const list = sorted(await client.list('tasks'));
  expect(list.map((x) => x.title)).toEqual(['A edited', 'C']);
  await client.toggle(list[0]);
  expect((await client.list('tasks')).some((x) => x.completedAt)).toBe(true);
  await undo.pop()!.restore();
  expect((await client.list('tasks')).every((x) => x.status === 'todo')).toBe(
    true
  );
  await client.archive('tasks', list[0]._id);
  expect(await client.list('tasks')).toHaveLength(1);
  await undo.pop()!.restore();
  expect(sorted(await client.list('tasks'))).toEqual([
    expect.objectContaining({ _id: draft[0].id }),
    expect.objectContaining({ _id: draft[2].id }),
  ]);
});
test('reject all, changed replays and invalid batches do not write', async () => {
  const { client } = await owner();
  const draft = proposal('A');
  draft[0].decision = 'drop';
  expect(await client.plan(accepted(draft, 1))).toEqual([]);
  expect(await client.list('tasks')).toEqual([]);
  const row = { title: 'hello', dueAt: 1, id: uuid() };
  await client.plan([row]);
  await expect(
    client.plan([
      { ...row, id: uuid() },
      { ...row, title: 'changed' },
    ])
  ).rejects.toMatchObject({ code: 'conflict' });
  expect(await client.list('tasks')).toHaveLength(1);
});
test('practice isolates second owner, rejects admin and clears on exit', async () => {
  const { adapter, uid, client } = await owner();
  const other = uuid();
  await expect(adapter.data.list(other, 'tasks')).rejects.toMatchObject({
    code: 'forbidden',
  });
  await expect(
    adapter.data.create(other, 'goals', { title: 'test' })
  ).rejects.toMatchObject({ code: 'forbidden' });
  await expect(adapter.data.approvals(uid)).rejects.toMatchObject({
    code: 'forbidden',
  });
  await expect(
    adapter.data.decideApproval(uid, other, 'approved')
  ).rejects.toMatchObject({ code: 'forbidden' });
  await client.create('goals', { title: 'test' });
  await adapter.signOut();
  await expect(client.list('goals')).rejects.toMatchObject({ code: 'session' });
  expect(await (await owner()).client.list('goals')).toEqual([]);
});
test('stale edits cannot be undone, restores expire at five minutes', async () => {
  let now = 100;
  const { client, undo } = await owner(() => now);
  const id = await client.create('tasks', {
    title: 'test',
    status: 'todo',
    priority: 'medium',
  });
  await client.toggle((await client.list('tasks'))[0]);
  await client.update('tasks', id, { title: 'new' });
  await expect(undo.pop()!.restore()).rejects.toMatchObject({ code: 'stale' });
  await client.archive('tasks', id);
  now += 300000;
  await expect(undo.pop()!.restore()).rejects.toMatchObject({
    code: 'expired',
  });
});
test('changed identity during a save discards its result', async () => {
  const { client } = await owner();
  const saving = client.create('goals', { title: 'A' });
  client.close();
  await expect(saving).rejects.toMatchObject({ code: 'session' });
});
test('an unconfirmed generated insert blocks replay and an explicit ID reconciles', async () => {
  const { client, adapter } = await owner();
  const original = adapter.data.create;
  let calls = 0;
  adapter.data.create = async (...args) => {
    calls++;
    await original(...args);
    return fail('unconfirmed');
  };
  await expect(client.create('goals', { title: 'A' })).rejects.toMatchObject({
    code: 'unconfirmed',
  });
  await expect(client.create('goals', { title: 'A' })).rejects.toMatchObject({
    code: 'unconfirmed',
  });
  expect(calls).toBe(1);
  const id = uuid();
  expect(await client.create('notes', { title: 'A', body: '' }, id)).toBe(id);
});
test('day, check-in and time block constraints', async () => {
  const { client } = await owner();
  const date = '2026-01-01';
  const note = { title: 'day', body: '', date, pageType: 'daily' as const };
  await client.create('notes', note);
  await expect(client.create('notes', note)).rejects.toMatchObject({
    code: 'conflict',
  });
  const habitId = await client.create('habits', {
    name: 'check',
    cadence: 'daily',
  });
  const check = {
    habitId,
    localDate: date,
    checkedAt: 1,
    source: 'today' as const,
  };
  await client.create('habit_check_ins', check);
  await expect(client.create('habit_check_ins', check)).rejects.toMatchObject({
    code: 'conflict',
  });
  const id = uuid();
  await client.block({
    action: 'create',
    id,
    title: 'A',
    kind: 'habit',
    habitId,
    localDate: date,
    startMinute: 0,
    startsAtMs: clock().at(date),
    endsAtMs: clock().at(date) + 300000,
    durationMinutes: 5,
  });
  const version = (await client.list('time_blocks'))[0].updatedAt;
  await client.block({ action: 'status', id, version, status: 'done' });
  await expect(
    client.block({ action: 'remove', id, version })
  ).rejects.toMatchObject({ code: 'stale' });
});
test('non-UTC midnight, spring gap, fall fold, half-open points and ISO boundaries', () => {
  const ny = clock('America/New_York');
  expect(ny.day(Date.parse('2026-01-01T04:59Z'))).toBe('2025-12-31');
  expect(ny.at('2026-03-09') - ny.at('2026-03-08')).toBe(23 * 3600000);
  expect(ny.at('2026-11-02') - ny.at('2026-11-01')).toBe(25 * 3600000);
  expect(() => ny.at('2026-03-08', '02:30')).toThrow();
  expect(ny.time(ny.at('2026-11-01', '01:30'))).toBe('01:30');
  expect(() => ny.at('2026-02-30')).toThrow();
  expect(mondayOf('2026-W01')).toBe('2025-12-29');
  expect(mondayOf('2025-W53')).toBeUndefined();
  expect(isoWeek('2027-01-01')).toBe('2026-W53');
  expect(weekStart('2026-01-01', 0)).toBe('2025-12-28');
  const start = '2026-10-10',
    end = shift(start, 1);
  expect(
    intersects({ title: 'a', startsAtMs: ny.at(end) }, start, end, ny)
  ).toBe(false);
  expect(
    intersects({ title: 'a', startsAtMs: ny.at(start) }, start, end, ny)
  ).toBe(true);
  expect(
    intersects(
      { title: 'a', startDate: shift(start, -1), endDate: start },
      start,
      end,
      ny
    )
  ).toBe(false);
});
test('lossless broken blocks, stable inline IDs, independent template copies', () => {
  const bad = '```json tempo\nnot-json\n```\n';
  const source = addInline(bad + 'Hello {{date}}', 'משימה');
  const part = parseTempoBlocks(source).find((s) => s.kind === 'valid');
  if (part?.kind !== 'valid') throw Error('Missing inline task');
  const next = toggleInline(source, part.block.id);
  expect(next.startsWith(bad + 'Hello')).toBe(true);
  expect(visible(next)).not.toContain('not-json');
  expect(visible(next)).toContain('משימה');
  expect(next).toContain(part.block.id);
  expect(() => toggleInline(next, 'absent')).toThrow();
  const copy = expand(next, '2026-01-01', 'he', true);
  expect(copy).not.toContain(part.block.id);
  expect(copy).toContain('Hello 2026-01-01');
  expect(
    parseTempoBlocks(next + next).filter((s) => s.kind === 'broken')
  ).toHaveLength(3);
});
test('import review deduplicates existing and incoming content without auto-selection', () => {
  const rows = candidates('Ａ  B\n Keep\nkeep ', 'claude', [
    {
      content: 'a b',
      sector: 'general',
      salience: 1,
      decayRate: 0,
      lastAccessed: 0,
      accessCount: 0,
      source: null,
      importedAt: null,
    },
  ]);
  expect(rows.map((r) => r.duplicate)).toEqual([true, false, true]);
  expect(rows.every((r) => !r.selected && r.source === 'claude')).toBe(true);
});
test('bilingual local crisis hold precedes coaching, focus excludes paused time', () => {
  for (const line of [
    'I want to die',
    'hurt myself',
    'אני רוצה למות',
    'להתאבד',
    'three nights without sleep',
  ])
    expect(crisis(line)).toBe(true);
  expect(crisis('I had a bad day')).toBe(false);
  expect(
    elapsed({ startedAt: 1000, pausedAt: 7000, pausedMs: 1000 }, 9000)
  ).toBe(5000);
});
