// bun scripts/ci-fast.ts from a worktree with frozen dependencies installed.
// Each shard invokes the same proved entry point as CI. Database tests keep
// their private clusters, including those in the ordered shared process.
import { readFileSync, statfsSync } from "node:fs";
import { availableParallelism, freemem, totalmem } from "node:os";
import { plan } from "./test-shards";

if (process.env.PLAYWRIGHT_BASE_URL || process.env.TEMPO_E2E_STORAGE_STATE)
  throw Error("Run local checks without preview or signed-in test settings");

const GiB = 1024 ** 3;
const diskFloor = totalmem() >= 48 * GiB ? 15 : 8;
function available() {
  if (process.platform !== "linux") return freemem() / GiB;
  const kb = /^MemAvailable:\s+(\d+)/m.exec(readFileSync("/proc/meminfo", "utf8"));
  return kb ? Number(kb[1]) / 1024 ** 2 : freemem() / GiB;
}
function disk() {
  const stat = statfsSync(".");
  return stat.bavail * stat.bsize / GiB;
}

const list = Bun.spawnSync([process.execPath, "scripts/test-suites.ts", "list"], { stderr: "inherit" });
if (!list.success) throw Error("Test discovery failed");
const shards = plan(list.stdout.toString(), readFileSync("scripts/test-suites.ts", "utf8"));
const queue = [
  { name: "lint", ram: 1, args: ["run", "lint"] },
  { name: "types", ram: 5, args: ["run", "typecheck"] },
  { name: "proof", ram: 1, args: ["scripts/test-shards.ts", "prove"] },
  { name: "e2e", ram: 8, args: ["x", "playwright", "test", "--workers=2", "--reporter=line"] },
  ...shards.map(({ job }) => ({ name: job, ram: 3, args: ["scripts/test-shards.ts", job] })),
];

// Cap total reservations at startup, and check current available memory
// again before each admission so a neighbouring workload can take priority.
const budget = Math.floor(available()) - 2;
if (budget < Math.max(...queue.map(task => task.ram)))
  throw Error("Local checks need 10 GiB available to start");
const limit = Math.max(1, Math.floor(availableParallelism() / 2));
const active = new Map<string, Promise<void>>();
let reserved = 0;
let interrupted = false;
async function run(task: typeof queue[number]) {
  const started = performance.now();
  const env = { ...process.env };
  if (task.name === "e2e") {
    const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
    env.TEMPO_CI_PORT = String(probe.port);
    probe.stop(true);
    env.CI = "1";
  }
  console.log("Starting", task.name, "with", available().toFixed(1), "GiB available");
  const proc = Bun.spawn([process.execPath, ...task.args], {
    env, stdout: "inherit", stderr: "inherit", detached: process.platform !== "win32",
  });
  const stop = () => {
    interrupted = true;
    process.exitCode = 1;
    if (proc.exitCode !== null) return;
    if (process.platform === "win32") proc.kill();
    else process.kill(-proc.pid, "SIGINT");
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const guard = setInterval(() => {
    if (disk() <= diskFloor) {
      console.error("Disk floor reached, stopping", task.name);
      stop();
    }
  }, 2000);
  const code = await proc.exited;
  clearInterval(guard);
  process.off("SIGINT", stop);
  process.off("SIGTERM", stop);
  console.log(task.name, "exit", code, Math.round(performance.now() - started), "ms");
  if (code !== 0) process.exitCode = 1;
}

while ((!interrupted && queue.length) || active.size) {
  const room = Math.min(budget - reserved, available() - 2);
  const index = queue.findIndex(task => task.ram <= room);
  if (!interrupted && index >= 0 && active.size < limit && disk() > diskFloor + 1) {
    const task = queue.splice(index, 1)[0]!;
    reserved += task.ram;
    active.set(task.name, run(task).catch(error => {
      console.error(task.name, error);
      process.exitCode = 1;
    }).finally(() => {
      active.delete(task.name);
      reserved -= task.ram;
    }));
  } else if (active.size) {
    await Promise.race(active.values());
  } else {
    throw Error("Insufficient free disk or memory for " + queue.map(task => task.name).join(", "));
  }
}
