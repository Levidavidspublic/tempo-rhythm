import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";

type OnDecode = (mode: "cold" | "warm", start: number, finish: number) => void;

type Worker = ChildProcessByStdio<Writable, Readable, null>;

/** Server-owned executable and arguments only. Never accept paths from a request. */
export function createPool(executable: string, args: string[], onDecode?: OnDecode) {
  const idle: Worker[] = [];
  const workers = new Set<Worker>();
  let closed = false;

  function discard(child: Worker) {
    workers.delete(child);
    const index = idle.indexOf(child);
    if (index >= 0) idle.splice(index, 1);
    if (child.exitCode === null && !child.killed) child.kill();
  }
  function launch() {
    const child = spawn(executable, args, { stdio: ["pipe", "pipe", "ignore"], env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV } });
    workers.add(child);
    child.once("close", () => discard(child));
    child.on("error", () => discard(child));
    child.stdin.on("error", () => discard(child));
    child.stdout.on("error", () => discard(child));
    return child;
  }

  async function decode(pcm: Uint8Array, signal: AbortSignal) {
    if (closed || signal.aborted || !pcm.length || pcm.length > 960000 || pcm.length % 2) throw Error();
    if (!idle.length && workers.size >= 2) throw Error();
    const start = performance.now();
    const mode = idle.length ? "warm" : "cold";
    const child = idle.pop() ?? launch();
    return new Promise<string>((resolve, reject) => {
      let line = "";
      const timeout = setTimeout(fail, 15000);
      function detach() {
        clearTimeout(timeout);
        signal.removeEventListener("abort", fail);
        child.off("close", fail);
        child.stdout.off("data", receive);
        line = "";
      }
      function fail() {
        detach();
        discard(child);
        reject(new Error("Speech unavailable."));
      }
      function receive(chunk: Buffer) {
        line += chunk.toString("ascii");
        if (line.length > 100000) return fail();
        if (!line.endsWith("\n")) return;
        try {
          const text: unknown = JSON.parse(line);
          if (typeof text !== "string" || text.length > 8000 || closed) return fail();
          detach();
          idle.push(child);
          resolve(text);
          onDecode?.(mode, start, performance.now());
        } catch {
          fail();
        }
      }
      child.once("close", fail);
      child.stdout.on("data", receive);
      signal.addEventListener("abort", fail, { once: true });
      const header = Buffer.alloc(4);
      header.writeUInt32LE(pcm.length);
      child.stdin.write(header);
      child.stdin.write(pcm);
    });
  }
  return {
    decode,
    close() {
      closed = true;
      for (const child of workers) discard(child);
    },
  };
}

/** No worker or model is started at import. Only call after deployment clearance. */
export function parakeet(python: string, worker: string, modelDirectory: string, onDecode?: OnDecode) {
  return createPool(python, ["-B", worker, "--approved", modelDirectory], onDecode);
}
