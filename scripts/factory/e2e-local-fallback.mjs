import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export async function verifyLocalBuild(phase, origin, sha, {
  fetchHealth = fetch, now = Date.now, pause = sleep,
} = {}) {
  if (!['before', 'after'].includes(phase) || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
      !/^[0-9a-f]{40}$/.test(sha)) throw new Error('Invalid local verification target');

  const deadline = now() + 60_000;
  do {
    const url = new URL('/api/health', origin);
    url.searchParams.set('revision-check', String(now()));
    let response;
    try {
      response = await fetchHealth(url, {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      // Only wait for the socket to open. Never retry a failed revision assertion.
      if (phase !== 'before' || error.cause?.code !== 'ECONNREFUSED') throw error;
      await pause(1000);
      continue;
    }
    const health = response.status === 200 ? await response.json() : null;
    if (health?.ok !== true || health.service !== 'tempo-web' || health.revision !== sha) {
      throw new Error('Local tempo-web did not prove revision ' + sha);
    }
    return;
  } while (now() < deadline);
  throw new Error('Local tempo-web did not start within 60 seconds');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await verifyLocalBuild(process.argv[2], process.env.LOCAL_URL, process.env.LOCAL_SHA);
  console.log('Verified local tempo-web revision ' + process.env.LOCAL_SHA);
}
