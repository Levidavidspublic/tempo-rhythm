import { createHash } from "node:crypto";

// Match all statements, including their boundaries. Never edit existing receipts.
const waitlist = "76fc3b68ce2f950b5e99e549e263f94ffc512d9d8905aeff6426b129651d87c3";
const launch = "0e55dddfe5ab94593e5b7864f5134a147e94121158185db0d9cb036613a993c3";

function verify(applied, version, name, digest) {
  const row = applied.get(version);
  if (!row || row.name !== name || row.statements.some((s) => s.includes("\u001f")) ||
      createHash("sha256").update(row.statements.join("\u001f")).digest("hex") !== digest) {
    throw new Error("Unrecognized historical receipt at " + version);
  }
}

// Keep the two constraint changes in separate commits, in source order.
// Preview keeps its original versions. The deployed SQL stays byte-for-byte identical.
const forward = new Map([
  ["20261205150000", "20261212090000"],
  ["20261205160000", "20261212090100"],
  ["20261205160100", "20261212090200"],
]);

export function reconcileHistory(target, applied, files) {
  if (target === "preview" && applied.has("20261204093744")) {
    verify(applied, "20261204093744", "waitlist", waitlist);
    return { files, verified: ["20261204093744"] };
  }
  if (target !== "production" ||
      (!applied.has("20261204093758") && !applied.has("20261204100000"))) {
    return { files, verified: [] };
  }
  verify(applied, "20261204093758", "waitlist", waitlist);
  verify(applied, "20261204100000", "launch-waitlist-signups", launch);
  for (const version of forward.keys()) {
    if (applied.has(version) || !files.some((file) => file.version === version)) {
      throw new Error("Missing source or ambiguous production history.");
    }
  }
  const mapped = files.map((file) => ({
    ...file,
    version: forward.get(file.version) ?? file.version,
  }));
  mapped.sort((a, b) => a.version.localeCompare(b.version));
  return { files: mapped, verified: ["20261204093758", "20261204100000"] };
}
