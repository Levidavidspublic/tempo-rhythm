import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseServerAddress } from "./urls";

/** The packaged app opens this one address. A missing file means the person still picks a server. */
export function readBuildServer(root = join(__dirname, "..", "..")): string | null {
  try {
    const parsed = JSON.parse(readFileSync(join(root, "build-server.json"), "utf8")) as {
      server?: unknown;
    };
    if (typeof parsed.server !== "string") return null;
    return parseServerAddress(parsed.server)?.origin ?? null;
  } catch {
    return null;
  }
}

export function aboutDetail(desktop: string, web: string): string {
  return `Desktop ${desktop}\nWeb ${web}`;
}
