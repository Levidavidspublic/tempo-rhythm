import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseServerAddress } from "./urls";

export function readBuildServer(folder: string): string | null {
  try {
    const server: unknown = JSON.parse(readFileSync(join(folder, "site.json"), "utf8"));
    return typeof server === "string" ? parseServerAddress(server)?.origin ?? null : null;
  } catch {
    return null;
  }
}

export function aboutText(desktop: string, web: string): string {
  return `Desktop version: ${desktop}\nWeb version: ${web}`;
}

export function aboutDetail(desktop: string, web: string): string {
  return `Desktop ${desktop}\nWeb ${web}`;
}
