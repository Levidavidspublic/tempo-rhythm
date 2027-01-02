// Calls the wake-up address once a minute on a test machine. Stop it with Ctrl+C.
//   TEMPO_CRON_SECRET=<the same value the web server has> bun scripts/tempo-tick.ts
// The port comes from TEMPO_WALK_WEB_PORT (3219 when it is not set). `--once` calls it one time.
const secret = process.env.TEMPO_CRON_SECRET?.trim();
if (!secret) {
  console.error("missing TEMPO_CRON_SECRET");
  process.exit(1);
}
const url = `http://127.0.0.1:${process.env.TEMPO_WALK_WEB_PORT || "3219"}/api/flow/tick`;
const once = process.argv.includes("--once");
for (;;) {
  const status = await fetch(url, {
    method: "POST",
    headers: { "x-tempo-cron-secret": secret },
    signal: AbortSignal.timeout(50_000),
  }).then(
    (r) => r.status,
    () => 0
  );
  console.log(`${new Date().toISOString()} tick ${status || "no answer"}`);
  if (once) process.exit(status === 200 ? 0 : 1);
  await Bun.sleep(60_000);
}
