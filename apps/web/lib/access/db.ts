// Server only: one way into the access area's SQL. Small on purpose, because the proxy loads it on every request.
import { createHmac } from "node:crypto";
import { createAdminClient } from "@insforge/sdk";
import type { Rpc } from "../server/ops/connect";

/** Stands for the server itself. No account has this id, so no signed-in person can ask for its work. */
export const SERVER = "00000000-0000-0000-0000-000000000000";

let told = false;

/** Every InsForge sign-in needs both settings. Without one nobody gets a code, so the log names it once. */
function settings() {
  const baseUrl = process.env.NEXT_PUBLIC_INSFORGE_URL?.trim();
  const apiKey = process.env.INSFORGE_API_KEY?.trim();
  const missing = [!baseUrl && "NEXT_PUBLIC_INSFORGE_URL", !apiKey && "INSFORGE_API_KEY"].filter(Boolean);
  if (missing.length && !told) {
    told = true;
    console.error(`InsForge sign-in cannot work: ${missing.join(" and ")} is not set. See DEPLOY.md.`);
  }
  if (!baseUrl || !apiKey || new URL(baseUrl).protocol !== "https:") throw Error("Unavailable");
  return { baseUrl, apiKey };
}

export const accessRpc: Rpc = async (name, args) => {
  const admin = createAdminClient({
    ...settings(),
    retryCount: 0,
    timeout: 8000,
    fetch: Object.assign(
      (url: Parameters<typeof fetch>[0], init?: RequestInit) =>
        fetch(url, { ...init, redirect: "error", cache: "no-store" }),
      { preconnect: fetch.preconnect }
    ),
  });
  const { data, error } = await admin.database.rpc(name, args);
  if (error || !data || typeof data !== "object") throw Error("Unavailable");
  return data as Record<string, unknown>;
};

/** The server's own work. It throws when the database cannot do it. */
export const serverWork = (db: Rpc, op: string, a: Record<string, unknown>) =>
  db("flow_access", { u: SERVER, op, a });

/** A keyed hash. Without the server's own key it cannot be worked back to an email, an address or a password. */
export function keyed(purpose: string, value: string, encoding: "hex" | "base64url" = "hex") {
  return createHmac("sha256", settings().apiKey).update(`tempo:${purpose}:${value}`).digest(encoding);
}
