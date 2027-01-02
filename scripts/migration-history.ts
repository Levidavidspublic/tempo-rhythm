import { createHash } from "node:crypto";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The ledger removes comments outside literals. Only comments between
// statements can also be skipped by the deploy guard.
export function checkComments(sql: string, file: string) {
  let inStatement = false;
  const fail = (i: number, message: string): never => {
    throw new Error(`${file}:${sql.slice(0, i).split("\n").length}: ${message}`);
  };
  const identifier = /[a-z_\u0080-\uffff][\w$\u0080-\uffff]*/iy;
  const dollar = /\$(?:[a-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/iy;
  for (let i = 0; i < sql.length;) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === ";") { inStatement = false; i++; continue; }

    if (sql.startsWith("--", i) || sql.startsWith("/*", i)) {
      if (inStatement) fail(i, "Move the comment directly above the SQL statement.");
      if (c === "-") {
        while (i < sql.length && sql[i] !== "\n" && sql[i] !== "\r") i++;
      } else {
        const start = i;
        i += 2;
        let depth = 1;
        while (depth && i < sql.length) {
          if (sql.startsWith("/*", i)) { depth++; i += 2; }
          else if (sql.startsWith("*/", i)) { depth--; i += 2; }
          else i++;
        }
        if (depth) fail(start, "Unclosed block comment");
      }
      continue;
    }

    inStatement = true;
    const escape = (c === "e" || c === "E") && sql[i + 1] === "'";
    if (escape || c === "'" || c === '"') {
      if (escape) i++;
      const start = i;
      const quote = sql[i++];
      while (i < sql.length) {
        if (escape && sql[i] === "\\") i += 2;
        else if (sql[i] !== quote) i++;
        else if (sql[i + 1] === quote) i += 2;
        else break;
      }
      if (i >= sql.length) fail(start, "Unclosed quote");
      i++;
      continue;
    }

    // Consume whole identifiers because PostgreSQL allows $ within them.
    identifier.lastIndex = dollar.lastIndex = i;
    const tag = dollar.exec(sql)?.[0];
    if (tag) {
      const end = sql.indexOf(tag, i + tag.length);
      if (end < 0) fail(i, "Unclosed dollar quote");
      i = end + tag.length;
    } else {
      i = identifier.test(sql) ? identifier.lastIndex : i + 1;
    }
  }
}

export function checkHistory(root = join(import.meta.dir, "../insforge"), add = false) {
  const manifest = join(root, "migrations.sha256");
  const dir = join(root, "migrations");
  const pinned = new Map<string, string>();
  const history = readFileSync(manifest, "utf8");
  if (!history.endsWith("\n")) throw new Error("Expected a newline after the last fingerprint");
  for (const line of history.slice(0, -1).split("\n")) {
    const match = /^([a-f0-9]{64})  (\d{14}_[a-z0-9-]+\.sql)$/.exec(line);
    if (!match || pinned.has(match[2])) throw new Error(`Invalid migration fingerprint: ${line}`);
    pinned.set(match[2], match[1]);
  }

  const additions: string[] = [];
  for (const file of readdirSync(dir).sort()) {
    if (!/^\d{14}_[a-z0-9-]+\.sql$/.test(file)) throw new Error(`Invalid migration name: ${file}`);
    const bytes = readFileSync(join(dir, file));
    checkComments(bytes.toString("utf8"), file);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (!pinned.has(file)) additions.push(`${digest}  ${file}\n`);
    else if (pinned.get(file) !== digest) throw new Error(`Changed migration: ${file}`);
    pinned.delete(file);
  }
  if (pinned.size) throw new Error(`Removed migration: ${[...pinned.keys()].join(", ")}`);
  if (!additions.length) return;
  if (!add) throw new Error(`Missing fingerprint. Run bun scripts/migration-history.ts --add\n${additions.join("")}`);
  // Append only after every pinned file has passed. Never refresh an old digest.
  appendFileSync(manifest, additions.join(""));
}

if (import.meta.main) checkHistory(undefined, Bun.argv[2] === "--add");
