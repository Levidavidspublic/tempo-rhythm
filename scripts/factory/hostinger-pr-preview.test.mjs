import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findPreview, previewAttempt, previewRow, probeServedRevision, resolvePreview, temporaryGitHubError } from './hostinger-pr-preview.mjs';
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
const staleNotice = { ...notice, body: notice.body.replace('0300673', '1234567') };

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
  assert.equal(await findPreview(input, api, async () => [staleNotice]), null);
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

test('a release PR (integration -> release) uses the per-PR preview and never probes the live site', async () => {
  const repo = 'owner/repo';
  const input = { repo, number: '42', head };
  const releasePr = {
    state: 'open',
    head: { sha: head, ref: 'integration', repo: { full_name: repo } },
    base: { ref: 'release', repo: { full_name: repo } },
  };
  const api = async path => path.includes('/commits/') ? { sha: head } : releasePr;
  const probed = [];
  const probe = async (origin, sha) => {
    assert.notEqual(origin, origins.preview, 'the live site was probed');
    probed.push([origin, sha]);
    return 'match';
  };
  const noLiveVerify = () => assert.fail('the live site was verified');
  assert.deepEqual(await previewAttempt(input, { api, pages: async () => [notice], probe, verify: noLiveVerify }), {
    url, result: 'match',
  });
  assert.deepEqual(probed, [[url, head]]);
  assert.deepEqual(await previewAttempt(input, {
    api, pages: async () => [], probe: () => assert.fail('probed without a notice'), verify: noLiveVerify,
  }), { result: 'no-advertisement' });
});

const repo = 'owner/repo';
const openPr = { state: 'open', head: { sha: head } };
const api = async path => path.includes('/commits/') ? { sha: head } : openPr;
const pages = async () => [notice];

// Exercise the real polling loop and Actions outputs without network requests or wall-clock sleeps.
async function resolver(t, env = {}, dependencies = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'preview-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, 'output');
  await writeFile(output, '');
  const lines = [];
  let elapsed = 0;
  const run = () => resolvePreview({
    GITHUB_REPOSITORY: repo, PR_NUMBER: '42', HEAD_SHA: head, GITHUB_OUTPUT: output,
    PREVIEW_EVENT: 'pull_request', E2E_PREVIEW_FALLBACK: 'on', E2E_PREVIEW_HOSTINGER_WAIT_MINUTES: '1',
    ...env,
  }, {
    now: () => elapsed, pause: async ms => { elapsed += ms; }, report: async rows => lines.push(...rows),
    api, pages: async () => [], probe: async () => 'match', ...dependencies,
  });
  return { run, lines, minutes: () => elapsed / 60_000, output: () => readFile(output, 'utf8') };
}

test('only exact on changes the original PR and queue budgets and timeout failures', async t => {
  for (const value of [undefined, '', 'ON', 'On', 'on ', 'true', 'off']) {
    for (const event of ['pull_request', 'merge_group']) {
      const check = await resolver(t, { E2E_PREVIEW_FALLBACK: value, PREVIEW_EVENT: event });
      await assert.rejects(check.run(), /Hostinger has not confirmed the expected head .*no-advertisement=/);
      assert.equal(check.minutes(), event === 'pull_request' ? 60 : 20);
      assert.equal(await check.output(), '');
    }
  }
  const failed = await resolver(t, { E2E_PREVIEW_FALLBACK: '' }, { pages, probe: async () => 'dns' });
  await assert.rejects(failed.run(), /Hostinger preview did not prove the expected revision .*dns=/);
  assert.equal(await failed.output(), '');
});

test('missing notices allow fallback only at the configured deadline, defaulting to ten minutes', async t => {
  for (const value of [undefined, '', '0', '-1', '61', '1.5', '1x', ' 2', '1', '27', '60']) {
    const expected = ['1', '27', '60'].includes(value) ? Number(value) : 10;
    const check = await resolver(t, { E2E_PREVIEW_HOSTINGER_WAIT_MINUTES: value });
    await check.run();
    assert.equal(check.minutes(), expected);
    assert.equal(await check.output(), 'fallback=true\n');
    assert.deepEqual(check.lines, ['Hostinger preview checks: no-advertisement=' + (expected * 3 + 1)]);
  }
});

test('a stale notice waits until the deadline without resolving or probing the old commit', async t => {
  for (const event of ['pull_request', 'merge_group']) {
    const check = await resolver(t, { PREVIEW_EVENT: event }, {
      pages: async () => [staleNotice],
      api: async path => {
        assert.equal(path, '/repos/owner/repo/pulls/42');
        return openPr;
      },
      probe: () => assert.fail('stale preview was probed'),
    });
    await check.run();
    assert.equal(check.minutes(), 1);
    assert.equal(await check.output(), 'fallback=true\n');
    assert.deepEqual(check.lines, ['Hostinger preview checks: stale-advertisement=4']);
  }
});

test('an updated notice can still confirm the head after a stale notice', async t => {
  const notices = [staleNotice, notice];
  const check = await resolver(t, {}, { pages: async () => [notices.shift()] });
  await check.run();
  assert.equal(check.minutes(), 20 / 60);
  assert.equal(await check.output(), 'url=' + url + '\n');
  assert.deepEqual(check.lines.slice(-2), ['path: hostinger', 'sha: ' + head]);
});

test('without fallback a stale notice keeps the original wait and failure category', async t => {
  const check = await resolver(t, { E2E_PREVIEW_FALLBACK: undefined }, { pages: async () => [staleNotice] });
  await assert.rejects(check.run(), /Hostinger has not confirmed the expected head .*no-advertisement=181/);
  assert.equal(check.minutes(), 60);
  assert.equal(await check.output(), '');
});

test('queue fallback counts every unconfirmed result and emits no URL', async t => {
  const results = ['wrong-revision', 'http-503', 'wrong-revision'];
  let advertised = false;
  const check = await resolver(t, { PREVIEW_EVENT: 'merge_group' }, {
    pages: async () => {
      if (advertised) return [notice];
      advertised = true;
      return [];
    },
    probe: async () => results.shift(),
  });
  await check.run();
  assert.equal(check.minutes(), 1);
  assert.equal(await check.output(), 'fallback=true\n');
  assert.deepEqual(check.lines, ['Hostinger preview checks: http-503=1, no-advertisement=1, wrong-revision=2']);
});

test('a confirmed Hostinger URL wins even at the deadline, and the summary records the full head', async t => {
  const results = ['timeout', 'dns', 'wrong-revision', 'match'];
  const check = await resolver(t, {}, { pages, probe: async () => results.shift() });
  await check.run();
  assert.equal(await check.output(), 'url=' + url + '\n');
  assert.deepEqual(check.lines.slice(-2), ['path: hostinger', 'sha: ' + head]);
});

test('integrity errors cannot authorize fallback', async t => {
  for (const [dependencies, reason] of [
    [{ pages: async () => [notice, notice] }, /Multiple/],
    [{ pages: async () => [{ ...notice, body: notice.body.replace(row, '') }] }, /Invalid/],
    [{ pages: async () => Array(3000).fill({}) }, /complete comment listing/],
    [{ pages, api: async path => path.includes('/commits/') ? { sha: 'different' } : openPr }, /does not resolve/],
    [{ api: async () => ({ state: 'closed' }) }, /closed/],
    [{ api: async () => ({ state: 'open', head: { sha: 'changed' } }) }, /head changed/],
    [{ api: async () => { throw new Error('GitHub API GET /repos/o/r -> 403'); } }, /403/],
  ]) {
    const check = await resolver(t, {}, dependencies);
    await assert.rejects(check.run(), reason);
    assert.equal(check.minutes(), 0);
    assert.equal(await check.output(), '');
  }
});

test('transient GitHub failures retry but cannot authorize fallback at timeout', async t => {
  let calls = 0;
  const unavailable = async () => { throw new Error('GitHub API GET /repos/o/r -> 503'); };
  const check = await resolver(t, {}, { api: async () => ++calls === 1 ? openPr : unavailable() });
  await assert.rejects(check.run(), /503/);
  assert.equal(check.minutes(), 1);
  assert.equal(await check.output(), '');
  calls = 0;
  const recovered = await resolver(t, {}, { pages, api: async path => ++calls === 1 ? unavailable() : api(path) });
  await recovered.run();
  assert.equal(await recovered.output(), 'url=' + url + '\n');
});

test('post-test verification cannot switch paths or wait out a failed probe', async t => {
  for (const [expectedUrl, dependencies, reason] of [
    ['https://other.hostingersite.com', { pages }, /URL changed/],
    [url, {}, /no-advertisement=1/],
    [url, { pages: async () => [staleNotice] }, /no-advertisement=1/],
    [url, { pages, probe: async () => 'wrong-revision' }, /wrong-revision=1/],
  ]) {
    const check = await resolver(t, { EXPECTED_URL: expectedUrl }, dependencies);
    await assert.rejects(check.run(), reason);
    assert.equal(check.minutes(), 0);
    assert.equal(await check.output(), '');
  }
  const confirmed = await resolver(t, { EXPECTED_URL: url }, { pages });
  await confirmed.run();
  assert.equal(await confirmed.output(), 'url=' + url + '\n');
});

test('a failed independent promotion verification cannot become a fallback', async t => {
  const promotion = async () => ({
    state: 'open', head: { ref: 'integration', sha: head, repo: { full_name: repo } },
    base: { ref: 'master', repo: { full_name: repo } },
  });
  const results = ['match', 'dns', 'dns', 'dns'];
  const check = await resolver(t, {}, {
    api: promotion, probe: async () => results.shift(), verify: async () => { throw new Error('failed'); },
  });
  await assert.rejects(check.run(), /promotion-verification-failed=1/);
  assert.equal(await check.output(), '');
  const unavailable = await resolver(t, {}, { api: promotion, probe: async () => 'dns' });
  await unavailable.run();
  assert.equal(await unavailable.output(), 'fallback=true\n');
});

test('invalid resolver inputs or an invalid probe target cannot select the local path', async t => {
  for (const env of [{ HEAD_SHA: head.slice(0, 7) }, { PR_NUMBER: '0' }, { GITHUB_REPOSITORY: 'invalid' }]) {
    const check = await resolver(t, env);
    await assert.rejects(check.run(), /Missing repository/);
    assert.equal(await check.output(), '');
  }
  const check = await resolver(t, {}, { pages, probe: async () => 'invalid-target' });
  await assert.rejects(check.run(), /invalid-target/);
  assert.equal(await check.output(), '');
});
