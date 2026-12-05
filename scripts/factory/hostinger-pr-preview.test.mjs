import test from 'node:test';
import assert from 'node:assert/strict';
import { findPreview, previewRow, temporaryGitHubError } from './hostinger-pr-preview.mjs';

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
