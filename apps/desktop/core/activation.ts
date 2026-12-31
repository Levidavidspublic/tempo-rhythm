import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite } from "./store";

export const taskUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tag = /^[a-f0-9]{16}$/;
const scope = (server: string, person: string) =>
  createHash("sha256").update(JSON.stringify([server, person])).digest("hex");

// Keep routing independent of delivery receipts. A lookup never marks a
// reminder read, and the OS launch address contains only the native tag.
export function noticeRoutes(dir: string) {
  const file = join(dir, "notice-routes.json");
  const rows = new Map<string, [string, string]>();
  try {
    const stored = JSON.parse(readFileSync(file, "utf8"));
    if (Array.isArray(stored)) for (const row of stored.slice(-1024)) {
      if (!Array.isArray(row) || !row.every(v => typeof v === "string")) continue;
      const [id, owner, task] = row;
      if (id && owner && task && tag.test(id) && /^[a-f0-9]{64}$/.test(owner) && taskUuid.test(task)) rows.set(id, [owner, task]);
    }
  } catch { /* Unknown routes open Today. */ }
  return {
    save(id: string, server: string, person: string, task: string) {
      if (!tag.test(id) || !taskUuid.test(task)) return;
      rows.delete(id);
      rows.set(id, [scope(server, person), task]);
      if (rows.size > 1024) rows.delete(rows.keys().next().value!);
      try {
        atomicWrite(file, Buffer.from(JSON.stringify(Array.from(rows, ([key, pair]) => [key, ...pair]))));
      } catch { /* A read-only profile still gets live notifications. */ }
    },
    task(id: string, server: string, person?: string) {
      const row = rows.get(id);
      return person && row && row[0] === scope(server, person) ? row[1] : null;
    },
  };
}

export function windowsToast(id: string, title: string, body: string, button: string) {
  const link = `tempo://notice/${id}`;
  const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<toast activationType="protocol" launch="${link}"><visual><binding template="ToastGeneric">` +
    `<text>${xml(title)}</text><text>${xml(body)}</text></binding></visual>` +
    `<actions><action activationType="protocol" arguments="${link}" content="${button}"/></actions></toast>`;
}

type Restored = Pick<Electron.Notification, "id" | "once">;
export async function restoreMacNotices(history: () => Promise<Restored[]>, open: (id: string) => void) {
  const held = new Set<Restored>();
  for (const notice of await history()) {
    if (!tag.test(notice.id)) continue;
    held.add(notice);
    const activate = () => { if (held.delete(notice)) open(notice.id); };
    notice.once("click", activate);
    notice.once("action", activate);
  }
  return held;
}
