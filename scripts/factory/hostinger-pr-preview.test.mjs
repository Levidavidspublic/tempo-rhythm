import test from 'node:test';
import assert from 'node:assert/strict';
import { findPreview, previewAttempt, previewRow, probeServedRevision, temporaryGitHubError } from './hostinger-pr-preview.mjs';
import { origins } from './hostinger-release.mjs';

test('only transient GitHub transport and HTTP failures can be retried', () => {
  for (const status of [408, 429, 500, 503]) {
    assert.equal(temporaryGitHubError(new Error('GitHub API GET /repos/o/r -> ' + status + ' unavailable')), true);
  }
  for (const message of ['Invalid Hostinger preview table', 'PR closed or head changed', 'GitHub API GET /repos/o/r -> 404 Not Found']) {
    assert.equal(temporaryGitHubError(new Error(message)), false);
  }
  assert.equal(temporaryGitHubError(new TypeError('fetch failed')), true);
});

const host = 'broad-peachpuff-crane-08.hostingersite.com';
const url = 'https://' + host;
const head = '03006730d992adb590d56fbe57de555bbc742112';
const row = '| [' + host + '](' + url + ') | `0300673` | Dec 5, 2026 15:00 UTC |';
const notice = {
  user: { login: 'hostinger[bot]', id: 239733708 },
  performed_via_github_app: { id: 2163659 },
  body: '<!-- hostinger-pr-preview -->\n### Hostinger preview\n\n' + row,
};
test('only a single provider-authored preview row is accepted', () => {
  assert.deepEqual(previewRow([notice]), { url, commit: head.slice(0, 7) });
  for (const fake of [{ user: { ...notice.user, id: 1 } }, { performed_via_github_app: null }, { body: row }]) {
    assert.equal(previewRow([{ ...notice, ...fake }]), null);
  }
  assert.throws(() => previewRow([notice, notice]), /Multiple/);
  for (const invalid of [url + ':8080', url + '?p=1', url + '/foo', url + '.invalid', 'https://x@' + host]) {
    assert.throws(() => previewRow([{ ...notice, body: notice.body.replace(url, invalid) }]), /Invalid/);
  }
});
test('checks live PR state, commit resolution and the tested preview URL', async () => {
  const input = { repo: 'owner/repo', number: '42', head };
  const pages = async () => [notice];
  const api = async path => path.endsWith('/pulls/42') ? { head: { sha: head }, state: 'open' } : { sha: head };
  assert.equal(await findPreview(input, api, pages), url);
  assert.equal(await findPreview(input, api, async () => []), null);
  assert.equal(await findPreview(input, api, async () => [{ ...notice, body: notice.body.replace('0300673', '1234567') }]), null);
  await assert.rejects(findPreview(input, async () => ({ state: 'closed' }), pages), /closed/);
  await assert.rejects(findPreview(input, async path => path.includes('/commits/') ? { sha: 'different' } : api(path), pages), /resolve/);
  await assert.rejects(findPreview({ ...input, expectedUrl: 'https://other.hostingersite.com' }, api, pages), /URL changed/);
});

test('health probe reports only fixed failure categories and safe HTTP statuses', async () => {
  const privateDetail = 'https://private.invalid/path?value=redaction-fixture';
  const rejected = code => () => {
    throw new TypeError(privateDetail, { cause: { code, message: privateDetail } });
  };
  const valid = { ok: true, service: 'tempo-web', revision: head };
  const cases = [
    ['dns', rejected('ENOTFOUND')],
    ['dns', rejected('EAI_AGAIN')],
    ['tls', rejected('CERT_HAS_EXPIRED')],
    ['tls', rejected('ERR_TLS_CERT_ALTNAME_INVALID')],
    ['timeout', rejected('UND_ERR_CONNECT_TIMEOUT')],
    ['timeout', () => { throw new DOMException(privateDetail, 'TimeoutError'); }],
    ['transport', rejected('ECONNRESET')],
    ['transport', rejected(privateDetail)],
    ['http-503', () => new Response(privateDetail, { status: 503, statusText: privateDetail })],
    ['invalid-response', () => ({ status: privateDetail })],
    ['malformed-json', () => new Response(privateDetail)],
    ['malformed-payload', () => Response.json(null)],
    ['malformed-payload', () => Response.json({ ...valid, revision: head.slice(0, 7) })],
    ['unhealthy', () => Response.json({ ...valid, ok: false })],
    ['wrong-service', () => Response.json({ ...valid, service: privateDetail })],
    ['wrong-revision', () => Response.json({ ...valid, revision: 'a'.repeat(40) })],
    ['transport', () => ({ status: 200, json: rejected('UND_ERR_SOCKET') })],
    ['timeout', () => ({ status: 200, json: rejected('UND_ERR_BODY_TIMEOUT') })],
  ];
  for (const [expected, fetchHealth] of cases) {
    assert.equal(await probeServedRevision(url, head, fetchHealth), expected);
  }
});

test('health probe accepts only an exact, fresh HTTPS revision check', async () => {
  const neverFetch = () => assert.fail('Invalid target was fetched');
  for (const invalidOrigin of ['http://' + host, url + '/extra', 'https://user@' + host, 'invalid']) {
    assert.equal(await probeServedRevision(invalidOrigin, head, neverFetch), 'invalid-target');
  }
  assert.equal(await probeServedRevision(url, head.slice(0, 7), neverFetch), 'invalid-target');
  const exact = await probeServedRevision(url, head, async (healthUrl, options) => {
    assert.equal(healthUrl.origin, url);
    assert.equal(healthUrl.pathname, '/api/health');
    assert.match(healthUrl.searchParams.get('revision-check'), /^\d+$/);
    assert.deepEqual(Object.keys(options).sort(), ['cache', 'redirect', 'signal']);
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ ok: true, service: 'tempo-web', revision: head });
  });
  assert.equal(exact, 'match');
});

test('promotion health failures survive both phases and differ from a missing PR notice', async () => {
  const repo = 'owner/repo';
  const input = { repo, number: '42', head };
  const pr = {
    state: 'open',
    head: { sha: head, ref: 'integration', repo: { full_name: repo } },
    base: { ref: 'master', repo: { full_name: repo } },
  };
  const never = () => assert.fail('Unexpected verification call');
  const api = async () => pr;
  for (const expectedUrl of [undefined, origins.preview]) {
    for (const result of ['dns', 'timeout', 'http-503', 'wrong-revision']) {
      assert.deepEqual(await previewAttempt({ ...input, expectedUrl }, {
        api, pages: never, probe: async () => result, verify: never,
      }), { result });
    }
    const visited = [];
    const probe = async (...args) => { visited.push(args); return 'match'; };
    const verify = async (...args) => { visited.push(args); };
    assert.deepEqual(await previewAttempt({ ...input, expectedUrl }, { api, pages: never, probe, verify }), {
      url: origins.preview, result: 'match',
    });
    assert.deepEqual(visited, [[origins.preview, head], ['preview', origins.preview, head]]);
    assert.deepEqual(await previewAttempt({ ...input, expectedUrl }, {
      api, pages: never, probe, verify: async () => { throw new Error('redaction-fixture'); },
    }), { result: 'promotion-verification-failed' });
  }
  assert.deepEqual(await previewAttempt(input, {
    api: async () => ({ ...pr, head: { ...pr.head, ref: 'feature' } }),
    pages: async () => [], probe: never, verify: never,
  }), { result: 'no-advertisement' });
  await assert.rejects(previewAttempt({ ...input, expectedUrl: url }, {
    api, pages: never, probe: never, verify: never,
  }), /URL changed/);
});
