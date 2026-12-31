import { type Home, isHomeUrl } from "./address";
import type { ReachItem, ReachSettings } from "./notifications";

export const BRIDGE_TYPES = ["ready", "reminders", "signed-out", "draft", "history"] as const;

export type BridgeMessage =
  | { type: "ready" }
  | { type: "signed-out" }
  | { type: "history"; canGoBack: boolean }
  | { type: "draft"; fields: Record<string, string> }
  | { type: "reminders"; items: ReachItem[]; settings: ReachSettings | null };

const TYPES = new Set<string>(BRIDGE_TYPES);

function readSettings(value: unknown): ReachSettings | null {
  if (value == null) return null;
  if (typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const pausedUntil = row.pausedUntil == null ? null : Number(row.pausedUntil);
  if (pausedUntil !== null && !Number.isFinite(pausedUntil)) return null;
  if (typeof row.quietFrom !== "string" || typeof row.quietTo !== "string") return null;
  if (row.timezone != null && typeof row.timezone !== "string") return null;
  const maxPerDay = Number(row.maxPerDay);
  if (!Number.isFinite(maxPerDay)) return null;
  return {
    pausedUntil,
    quietFrom: row.quietFrom,
    quietTo: row.quietTo,
    timezone: typeof row.timezone === "string" ? row.timezone : null,
    maxPerDay,
  };
}

export function acceptBridge(
  raw: string,
  pageUrl: string,
  home: Home,
  development: boolean,
  fromTopFrame: boolean,
): BridgeMessage | null {
  if (!fromTopFrame) return null;
  if (!isHomeUrl(pageUrl, home, development)) return null;
  if (raw.length > 20_000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const message = parsed as { type?: unknown };
  if (typeof message.type !== "string" || !TYPES.has(message.type)) return null;
  if (message.type === "ready" || message.type === "signed-out") return { type: message.type };
  if (message.type === "history") {
    const canGoBack = (parsed as { canGoBack?: unknown }).canGoBack;
    if (typeof canGoBack !== "boolean") return null;
    return { type: "history", canGoBack };
  }
  if (message.type === "draft") {
    const fields = (parsed as { fields?: unknown }).fields;
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) return null;
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
      if (typeof value !== "string" || key.length > 200 || value.length > 20_000) return null;
      if (/password/i.test(key)) continue;
      clean[key] = value;
    }
    return { type: "draft", fields: clean };
  }
  const items = (parsed as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length > 50) return null;
  const cleanItems: ReachItem[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.kind !== "string" || typeof row.state !== "string") return null;
    if (typeof row.dueAt !== "number" || !Number.isFinite(row.dueAt)) return null;
    if (row.targetId !== null && typeof row.targetId !== "string") return null;
    cleanItems.push({
      id: row.id,
      kind: row.kind,
      dueAt: row.dueAt,
      targetId: row.targetId,
      state: row.state,
    });
  }
  const settings = readSettings((parsed as { settings?: unknown }).settings);
  if ((parsed as { settings?: unknown }).settings != null && !settings) return null;
  return { type: "reminders", items: cleanItems, settings };
}
