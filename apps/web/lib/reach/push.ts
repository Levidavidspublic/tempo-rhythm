// Server only: sends one browser message with web-push (MPL-2.0). Encrypts here, then uses fetch.
import { generateRequestDetails } from "web-push";
import { PUSH_LINE, type PushTarget, type ReachItem } from "./types";

/** Null when a setting is missing or not usable. Then messages stay inside the app. */
export function vapid(env: Record<string, string | undefined> = process.env) {
  const publicKey = env.TEMPO_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.TEMPO_VAPID_PRIVATE_KEY?.trim();
  const subject = env.TEMPO_VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject || !/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

// The address comes from a browser, and our server posts to it. Only the browsers' own message services are allowed.
const SERVICES =
  /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com|(?:[a-z0-9-]+\.)*push\.apple\.com)$/;
export function pushService(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string") return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && SERVICES.test(url.hostname);
  } catch {
    return false;
  }
}

export type Pushed = "sent" | "gone" | "failed";
/** Never throws and never tries again: a message must not arrive twice, and it is in the app anyway. */
export async function pushTo(
  target: PushTarget,
  item: Pick<ReachItem, "id" | "kind"> & { previewDevice?: string; body?: string; targetId?: string | null; waited?: number },
  details = vapid(),
  send: (url: string, init: RequestInit) => Promise<Response> = fetch
): Promise<Pushed> {
  if (!details || !pushService(target.endpoint)) return "failed";
  try {
    const { method, headers, body, endpoint } = generateRequestDetails(
      { endpoint: target.endpoint, keys: target.keys },
      // A preview is scoped to the subscription that opted in.
      JSON.stringify({ id: item.id, body: PUSH_LINE,
        taskPreview: item.previewDevice && item.previewDevice === target.id && !(item.waited && item.waited > 1) ? item.body : undefined,
        taskId: item.kind === "task" && item.targetId && !(item.waited && item.waited > 1) ? item.targetId : undefined,
        waited: item.waited && item.waited > 1 ? item.waited : undefined }),
      {
        vapidDetails: details,
        // "Start now" is no use an hour later.
        TTL: item.kind === "start" ? 900 : 10800,
        urgency: item.kind === "start" ? "high" : "normal",
        // A message that is still on its way is replaced, not doubled. 32 characters at most.
        topic: item.id.replaceAll("-", ""),
      }
    );
    const response = await send(endpoint, {
      method,
      headers: Object.fromEntries(
        Object.entries(headers)
          .filter(([name]) => name.toLowerCase() !== "content-length")
          .map(([name, value]) => [name, String(value)])
      ),
      body: new Uint8Array(body),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404 || response.status === 410) return "gone";
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
