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

export async function findPreview(input, api = gh, pages = ghAll, checkRevision = verifyRevision) {
  const preview = await lookupPreview(input, api, pages, checkRevision);
  return preview.url ?? null;
}

async function lookupPreview({ repo, number, head, expectedUrl, fallback }, api, pages, checkRevision) {
  const base = '/repos/' + repo;
  const pr = await api(base + '/pulls/' + number);
  if (pr.state !== 'open' || pr.head.sha !== head) throw new Error('PR closed or head changed');
  // Hostinger builds integration on the stable site and posts no per-PR notice for promotion.
  // Promotion = integration -> release (docs/RELEASE.md) or the older integration -> master.
  // checkRevision still proves the stable site serves this exact head; release never falls back.
  if (pr.head.ref === 'integration' && ['release', 'master'].includes(pr.base?.ref) &&
      pr.head.repo?.full_name === repo && pr.base.repo?.full_name === repo) {
    if (expectedUrl && expectedUrl !== origins.preview) throw new Error('Preview URL changed during tests');
    try {
      await checkRevision('preview', origins.preview, head);
    } catch (error) {
      if (expectedUrl) throw error;
      return { result: 'no-advertisement' }; // The stable build may still be deploying.
    }
    return { url: origins.preview };
  }
  const comments = await pages(base + '/issues/' + number + '/comments');
  if (comments.length >= 3000) throw new Error('Cannot verify a complete comment listing');
  const row = previewRow(comments);
  if (!row) return { result: 'no-advertisement' };
  if (!head.startsWith(row.commit)) {
    // The bot updates a single notice in place. Never probe a previous head's URL.
    return { result: fallback ? 'stale-advertisement' : 'no-advertisement' };
  }
  const resolved = await api(base + '/commits/' + row.commit);
  if (resolved.sha !== head) throw new Error('Advertised commit does not resolve to the PR head');
  if (expectedUrl && row.url !== expectedUrl) throw new Error('Preview URL changed during tests');
  return { url: row.url };
}

export function temporaryGitHubError(error) {
  if (error instanceof TypeError && error.message === 'fetch failed') return true;
  return /^GitHub API GET [^ ]+ -> (?:408|429|5\d\d)\b/.test(error.message);
}

const dnsCodes = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL', 'ENODATA']);
const tlsCodes = new Set([
  'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
]);
const timeoutCodes = new Set([
  'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT',
]);

function transportFailure(error, signal) {
  const code = error?.cause?.code ?? error?.code;
  if (signal.aborted || error?.name === 'TimeoutError' || timeoutCodes.has(code)) return 'timeout';
  if (dnsCodes.has(code)) return 'dns';
  if (tlsCodes.has(code) || (typeof code === 'string' && /^ERR_(?:TLS|SSL)_/.test(code))) return 'tls';
  return 'transport';
}

// Only fetch the HTTPS origin already validated by lookupPreview. Never forward GitHub credentials.
export async function probeServedRevision(origin, sha, fetchHealth = fetch) {
  let healthUrl;
  try {
    healthUrl = new URL('/api/health', origin);
  } catch {
    return 'invalid-target';
  }
  if (healthUrl.origin !== origin || healthUrl.protocol !== 'https:' || !/^[a-f0-9]{40}$/.test(sha)) {
    return 'invalid-target';
  }
  healthUrl.searchParams.set('revision-check', String(Date.now()));
  const signal = AbortSignal.timeout(10_000);
  let response;
  try {
    response = await fetchHealth(healthUrl, { cache: 'no-store', redirect: 'error', signal });
  } catch (error) {
    return transportFailure(error, signal);
  }
  if (response.status !== 200) {
    return Number.isInteger(response.status) && response.status >= 100 && response.status <= 599
      ? 'http-' + response.status : 'invalid-response';
  }
  let health;
  try {
    health = await response.json();
  } catch (error) {
    return error instanceof SyntaxError ? 'malformed-json' : transportFailure(error, signal);
  }
  if (typeof health?.ok !== 'boolean' || typeof health.service !== 'string' ||
      typeof health.revision !== 'string' || !/^[a-f0-9]{40}$/.test(health.revision)) {
    return 'malformed-payload';
  }
  if (!health.ok) return 'unhealthy';
  if (health.service !== 'tempo-web') return 'wrong-service';
  return health.revision === sha ? 'match' : 'wrong-revision';
}

export async function servedRevisionMatches(origin, sha, fetchHealth = fetch) {
  return (await probeServedRevision(origin, sha, fetchHealth)) === 'match';
}

export async function previewAttempt(input, {
  api = gh, pages = ghAll, probe = probeServedRevision, verify = verifyRevision,
} = {}) {
  let promotionResult;
  const checkPromotion = async (target, origin, head) => {
    promotionResult = await probe(origin, head);
    if (promotionResult !== 'match') throw new Error('Promotion health probe failed');
    try {
      await verify(target, origin, head);
    } catch {
      promotionResult = 'promotion-verification-failed';
      throw new Error('Independent promotion verification failed');
    }
  };
  let preview;
  try {
    preview = await lookupPreview(input, api, pages, checkPromotion);
  } catch (error) {
    if (!promotionResult || promotionResult === 'match') throw error;
  }
  if (promotionResult && promotionResult !== 'match') return { result: promotionResult };
  if (!preview.url) return preview;
  return { url: preview.url, result: promotionResult ?? await probe(preview.url, input.head) };
}

export async function resolvePreview(env, { now = Date.now, pause = sleep, report = summary, ...dependencies } = {}) {
  const { GITHUB_REPOSITORY: repo, PR_NUMBER: number, HEAD_SHA: head, EXPECTED_URL: expectedUrl } = env;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !/^[1-9]\d*$/.test(number ?? '') ||
      !/^[a-f0-9]{40}$/.test(head ?? '')) throw new Error('Missing repository, PR number or full head SHA');
  // GitHub expressions compare strings case-insensitively. Check the raw switch here.
  // Release PRs (base release, docs/RELEASE.md) must pass on the real Hostinger preview: no local fallback.
  const fallback = env.E2E_PREVIEW_FALLBACK === 'on' && !expectedUrl && env.GITHUB_BASE_REF !== 'release';
  const minutes = env.E2E_PREVIEW_HOSTINGER_WAIT_MINUTES;
  const readinessMinutes = fallback
    ? (/^(?:[1-9]|[1-5][0-9]|60)$/.test(minutes) ? Number(minutes) : 10)
    : (env.PREVIEW_EVENT === 'pull_request' && !expectedUrl ? 60 : 20);
  const deadline = now() + readinessMinutes * 60_000;
  const pollDelay = () => fallback ? Math.min(20_000, Math.max(0, deadline - now())) : 20_000;
  const failures = new Map();
  do {
    let attempt;
    try {
      attempt = await previewAttempt({ repo, number, head, expectedUrl, fallback }, dependencies);
    } catch (error) {
      if (!temporaryGitHubError(error) || now() >= deadline) throw error;
      await pause(pollDelay());
      continue;
    }
    const { url, result } = attempt;
    if (result === 'match') {
      if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, 'url=' + url + '\n');
      const lines = ['Hostinger confirms ' + head + ' at ' + url + ' for PR #' + number];
      if (!expectedUrl) lines.push('path: hostinger', 'sha: ' + head);
      await report(lines);
      return;
    }
    failures.set(result, (failures.get(result) ?? 0) + 1);
    if (expectedUrl || now() >= deadline) {
      const counts = [...failures].sort(([a], [b]) => a.localeCompare(b))
        .map(([category, count]) => category + '=' + count).join(', ');
      // A matching promotion probe followed by a failed independent verification
      // is never evidence of an unavailable preview.
      if (fallback && !failures.has('promotion-verification-failed') && !failures.has('invalid-target')) {
        if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, 'fallback=true\n');
        await report(['Hostinger preview checks: ' + counts]);
        return;
      }
      const reason = result === 'no-advertisement'
        ? 'Hostinger has not confirmed the expected head'
        : 'Hostinger preview did not prove the expected revision';
      throw new Error(reason + ' (preview checks: ' + counts + ')');
    }
    await pause(pollDelay());
  } while (true);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  resolvePreview(process.env).catch(error => { console.error(error.message); process.exitCode = 1; });
}
