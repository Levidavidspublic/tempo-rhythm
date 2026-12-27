import { createServer } from "node:http";
import { statSync, readFileSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";
import { once } from "node:events";
import { Busy, createService, type Engine } from "./service";

function cpus(list: string) {
  const ids = new Set<number>();
  for (const entry of list.split(",")) {
    if (!/^\d+(-\d+)?$/.test(entry)) return new Set<number>();
    const [first, last = first] = entry.split("-").map(Number);
    if (last < first || last > 65535) return new Set<number>();
    for (let n = first; n <= last; n++) ids.add(n);
  }
  return ids;
}
export function separateCores(worker: string, web: string) {
  const own = cpus(worker),
    other = cpus(web);
  return own.size > 0 && own.size <= 2 && other.size > 0 && [...own].every((id) => !other.has(id));
}
function affinity(pid: number) {
  return (
    readFileSync(`/proc/${pid}/status`, "utf8").match(/^Cpus_allowed_list:\s*(.+)$/m)?.[1] ?? ""
  );
}

// Run in a separate cpuset before loading native code. No weights or voices are bundled.
export async function startWorker(path: string, webPid: number, load: () => Promise<Engine>) {
  if (!separateCores(affinity(process.pid), affinity(webPid)))
    throw new Error("Reserve separate CPUs");
  return listenPrivate(path, await load());
}

export async function listenPrivate(path: string, engine?: Engine) {
  const dir = statSync(dirname(path));
  if (
    !isAbsolute(path) ||
    !dir.isDirectory() ||
    (dir.mode & 0o077) !== 0 ||
    dir.uid !== process.getuid?.()
  )
    throw new Error("Private directory required");
  const service = createService(engine);
  const running = new Map<string, AbortController>();
  const server = createServer(async (req, res) => {
    const id = req.headers["x-stream-id"];
    if (req.method !== "POST" || typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id))
      return res.writeHead(400).end();
    if (req.url === "/stop") {
      running.get(id)?.abort();
      return res.writeHead(204).end();
    }
    const run = new AbortController();
    const stop = () => run.abort();
    req.socket.once("close", stop);
    req.once("aborted", stop);
    res.once("close", stop);
    res.once("finish", () => req.socket.off("close", stop));
    res.setHeader("Cache-Control", "no-store");
    if (
      req.method !== "POST" ||
      req.url !== "/speak" ||
      req.headers["content-type"] !== "application/json"
    )
      return res.writeHead(400).end();
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        if (body.length > 2048) return res.writeHead(413).end();
      }
      if (running.has(id)) return res.writeHead(409).end();
      running.set(id, run);
      const stream = await service.admit(JSON.parse(body), run.signal);
      if (!stream) return res.writeHead(503).end();
      res.setHeader("Content-Type", "audio/pcm");
      const reader = stream.getReader();
      try {
        for (;;) {
          const frame = await reader.read();
          if (frame.done) break;
          if (!res.write(frame.value)) await once(res, "drain", { signal: run.signal });
        }
        res.end();
      } finally {
        reader.releaseLock();
      }
    } catch (error) {
      run.abort();
      if (res.headersSent) res.destroy();
      else res.writeHead(error instanceof Busy ? 429 : 400).end();
    } finally {
      if (running.get(id) === run) running.delete(id);
    }
  });
  server.requestTimeout = 5000;
  server.maxConnections = 8;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(path, resolve);
  });
  return server;
}
