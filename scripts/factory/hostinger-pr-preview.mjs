import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { gh, ghAll, summary } from './gh-api.mjs';
import { origins, verifyRevision } from './hostinger-release.mjs';

export function previewRow(comments) {
  const notices = comments.filter(c =>
    c.user?.id === 239733708 && c.user.login === 'hostinger[bot]' &&
    c.performed_via_github_app?.id === 2163659 &&
    c.body?.startsWith('<!-- hostinger-pr-preview -->'));
  if (!notices.length) return null;
  if (notices.length !== 1) throw new Error('Multiple Hostinger preview notices on this PR');
  const rows = notices[0].body.split(/\r?\n/).filter(line => /^\|\s*\[/.test(line));
  const pattern = /^\|\s*\[([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.hostingersite\.com)\]\(https:\/\/\1\/?\)\s*\|\s*`([a-f0-9]{7,40})`\s*\|[^|]+\|\s*$/;
  const match = rows.length === 1 && pattern.exec(rows[0]);
  if (!match) throw new Error('Invalid Hostinger preview table');
  return { url: 'https://' + match[1], commit: match[2] };
}

export async function findPreview({ repo, number, head, expectedUrl }, api = gh, pages = ghAll, checkRevision = verifyRevision) {
  const base = '/repos/' + repo;
  const pr = await api(base + '/pulls/' + number);
  if (pr.state !== 'open' || pr.head.sha !== head) throw new Error('PR closed or head changed');
  // Hostinger builds integration on the stable site and posts no per-PR notice for promotion.
  if (pr.head.ref === 'integration' && pr.base?.ref === 'master' &&
      pr.head.repo?.full_name === repo && pr.base.repo?.full_name === repo) {
    if (expectedUrl && expectedUrl !== origins.preview) throw new Error('Preview URL changed during tests');
    try {
      await checkRevision('preview', origins.preview, head);
    } catch (error) {
      if (expectedUrl) throw error;
      return null; // The stable build may still be deploying. Keep the existing bounded poll.
    }
    return origins.preview;
  }
  const comments = await pages(base + '/issues/' + number + '/comments');
  if (comments.length >= 3000) throw new Error('Cannot verify a complete comment listing');
  const row = previewRow(comments);
  if (!row || !head.startsWith(row.commit)) return null;
  const resolved = await api(base + '/commits/' + row.commit);
  if (resolved.sha !== head) throw new Error('Advertised commit does not resolve to the PR head');
  if (expectedUrl && row.url !== expectedUrl) throw new Error('Preview URL changed during tests');
  return row.url;
}

export function temporaryGitHubError(error) {
  if (error instanceof TypeError && error.message === 'fetch failed') return true;
  return /^GitHub API GET [^ ]+ -> (?:408|429|5\d\d)\b/.test(error.message);
}

// The provider may update its PR notice before the new bundle is actually serving.
// Only fetch the HTTPS origin already validated by findPreview. Never forward GitHub credentials.
export async function servedRevisionMatches(origin, sha, fetchHealth = fetch) {
  try {
    const healthUrl = new URL('/api/health', origin);
    healthUrl.searchParams.set('revision-check', String(Date.now()));
    const response = await fetchHealth(healthUrl, {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
    if (response.status !== 200) return false;
    const health = await response.json();
    return health?.ok === true && health.service === 'tempo-web' && health.revision === sha;
  } catch {
    return false;
  }
}

async function main() {
  const { GITHUB_REPOSITORY: repo, PR_NUMBER: number, HEAD_SHA: head, EXPECTED_URL: expectedUrl } = process.env;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !/^[1-9]\d*$/.test(number ?? '') ||
      !/^[a-f0-9]{40}$/.test(head ?? '')) throw new Error('Missing repository, PR number or full head SHA');
  // Allow the initial PR deployment to settle. Keep the shorter queue and post-test budgets.
  const readinessMinutes = process.env.PREVIEW_EVENT === 'pull_request' && !expectedUrl ? 60 : 20;
  const deadline = Date.now() + readinessMinutes * 60_000;
  do {
    let url;
    try {
      url = await findPreview({ repo, number, head, expectedUrl });
    } catch (error) {
      if (!temporaryGitHubError(error) || Date.now() >= deadline) throw error;
      await sleep(20_000);
      continue;
    }
    if (url && await servedRevisionMatches(url, head)) {
      if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'url=' + url + '\n');
      await summary(['Hostinger confirms ' + head + ' at ' + url + ' for PR #' + number]);
      return;
    }
    if (expectedUrl || Date.now() >= deadline) {
      throw new Error(url
        ? 'Hostinger advertised this commit but its health endpoint did not serve the expected revision'
        : 'Hostinger has not confirmed the expected head');
    }
    await sleep(20_000);
  } while (true);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
