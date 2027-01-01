import { readFile, rename, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { parts } from "./catalog";

// One file per part in an operator-managed directory outside the web root.
// The CLI alone writes. Only a fixed result and a canonical UTC minute can leave this module.
function file(directory: string, flag: string) {
  if (!isAbsolute(directory) || !parts.some(part => part.flag === flag)) throw Error("Invalid proof target");
  return join(directory, flag + ".txt");
}

export async function record(directory: string, flag: string, outcome: string) {
  if (outcome !== "pass" && outcome !== "fail") throw Error("Invalid result");
  const path = file(directory, flag);
  const temp = path + "." + crypto.randomUUID();
  await writeFile(temp, outcome + " " + new Date().toISOString().slice(0, 16), { flag: "wx", mode: 0o600 });
  await rename(temp, path);
}

export async function proofs(directory?: string): Promise<Record<string, string>> {
  if (!directory) return {};
  const results: Record<string, string> = {};
  await Promise.all(parts.map(async ({ flag }) => {
    try {
      const raw = await readFile(file(directory, flag), "utf8");
      const match = /^(pass|fail) (\d{4}-\d\d-\d\dT\d\d:\d\d)$/.exec(raw);
      if (!match || new Date(match[2] + "Z").toISOString().slice(0,16) !== match[2]) throw Error();
      results[flag] = (match[1] === "pass" ? "Passed" : "Failed") + " · " + match[2].replace("T", " ") + " UTC";
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") results[flag] = "Check unavailable";
    }
  }));
  return results;
}
