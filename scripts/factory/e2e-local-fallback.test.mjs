import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyLocalBuild } from './e2e-local-fallback.mjs';

const origin = 'http://127.0.0.1:3000';
const sha = 'a'.repeat(40);
const health = { ok: true, service: 'tempo-web', revision: sha };
const refused = () => { throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }); };

test('both checks require a fresh, exact tempo-web revision without redirects or credentials', async () => {
  for (const phase of ['before', 'after']) {
    await verifyLocalBuild(phase, origin, sha, {
      fetchHealth(url, options) {
        assert.equal(url.origin, origin);
        assert.equal(url.pathname, '/api/health');
        assert.match(url.searchParams.get('revision-check'), /^\d+$/);
        assert.deepEqual(Object.keys(options).sort(), ['cache', 'redirect', 'signal']);
        assert.equal(options.cache, 'no-store');
        assert.equal(options.redirect, 'error');
        assert.ok(options.signal instanceof AbortSignal);
        return Response.json(health);
      },
    });
    for (const response of [
      Response.json(health, { status: 503 }), new Response('bad JSON'), Response.json(null),
      Response.json({ ...health, ok: false }), Response.json({ ...health, service: 'other' }),
      Response.json({ ...health, revision: sha.slice(0, 7) }), Response.json({ ...health, revision: 'b'.repeat(40) }),
    ]) {
      let calls = 0;
      await assert.rejects(verifyLocalBuild(phase, origin, sha, {
        fetchHealth: () => { calls++; return response; },
      }), /did not prove|JSON/);
      assert.equal(calls, 1);
    }
  }
});

test('only startup may wait for a refused connection and it has a deadline', async () => {
  let elapsed = 0;
  const clock = { now: () => elapsed, pause: async ms => { elapsed += ms; } };
  await verifyLocalBuild('before', origin, sha, {
    ...clock, fetchHealth: () => elapsed ? Response.json(health) : refused(),
  });
  assert.equal(elapsed, 1000);
  elapsed = 0;
  await assert.rejects(verifyLocalBuild('before', origin, sha, { ...clock, fetchHealth: refused }), /60 seconds/);
  assert.equal(elapsed, 60_000);
  await assert.rejects(verifyLocalBuild('after', origin, sha, { ...clock, fetchHealth: refused }), /fetch failed/);
  assert.equal(elapsed, 60_000);
});

test('invalid phases, non-loopback targets and abbreviated revisions fail before a request', async () => {
  for (const args of [['other', origin, sha], ['before', 'http://example.org:3000', sha],
    ['before', origin + '/other', sha], ['after', origin, sha.slice(0, 7)]]) {
    await assert.rejects(verifyLocalBuild(...args, { fetchHealth: () => assert.fail('unexpected request') }), /Invalid/);
  }
});
