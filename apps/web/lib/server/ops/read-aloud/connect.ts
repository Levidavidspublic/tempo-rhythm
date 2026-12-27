import { existsSync } from "node:fs";
import { request } from "node:http";
import { Readable } from "node:stream";
import { isAbsolute } from "node:path";
import type { Input } from "../../../../../../services/pocket-tts/service";

// The path is deployment configuration, never supplied by a caller.
export function connectPrivate(socketPath: string) {
  if (!isAbsolute(socketPath)) throw new Error("Expected a private socket");
  return (input: Input, signal: AbortSignal) =>
    new Promise<ReadableStream<Uint8Array> | null>((resolve, reject) => {
      if (!existsSync(socketPath)) return resolve(null);
      const id = crypto.randomUUID();
      // Some runtimes delay the socket close event while the generator is waiting.
      const cancel = () => {
        const stop = request(
          {
            socketPath,
            path: "/stop",
            method: "POST",
            agent: false,
            headers: { "x-stream-id": id },
            signal: AbortSignal.timeout(1000),
          },
          (res) => res.resume()
        );
        stop.on("error", () => {});
        stop.end();
      };
      signal.addEventListener("abort", cancel, { once: true });
      const req = request(
        {
          socketPath,
          path: "/speak",
          method: "POST",
          signal,
          agent: false,
          headers: { "Content-Type": "application/json", "x-stream-id": id },
        },
        (res) => {
          res.once("end", () => signal.removeEventListener("abort", cancel));
          const stop = () => res.destroy();
          signal.addEventListener("abort", stop, { once: true });
          res.once("close", () => signal.removeEventListener("abort", stop));
          if (signal.aborted) stop();
          if (res.statusCode === 200 && res.headers["content-type"] === "audio/pcm")
            return resolve(Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>);
          res.resume();
          if (res.statusCode === 429) return reject(new Error("Speech capacity"));
          if (res.statusCode === 503) resolve(null);
          else reject(new Error("Speech rejected"));
        }
      );
      req.on("error", (error: NodeJS.ErrnoException) => {
        if (!signal.aborted && (error.code === "ENOENT" || error.code === "ECONNREFUSED"))
          resolve(null);
        else reject(error);
      });
      req.end(JSON.stringify(input));
    });
}
