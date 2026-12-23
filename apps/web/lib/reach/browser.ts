// Browser only: turns this browser's messages on and off. public/sw.js shows them.

/** Why messages cannot be turned on here, in words for the screen. */
export const pushWords = {
  "no-key": "Browser messages are not set up on this site yet. Your messages still show here.",
  "home-screen":
    "On an iPhone or iPad, save Tempo to your home screen first. Open it from there and turn this on.",
  unsupported: "This browser can’t show messages from Tempo. They still show here.",
  blocked: "This browser blocks messages from Tempo. You can allow them in its site settings.",
  failed: "That didn’t work this time. Your messages still show here.",
} as const;
export type PushProblem = keyof typeof pushWords;

export function pushProblem(pushKey: string | null): PushProblem | null {
  if (!pushKey) return "no-key";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return /iPhone|iPad/.test(navigator.userAgent) ? "home-screen" : "unsupported";
  return Notification.permission === "denied" ? "blocked" : null;
}

/** This browser's push details, or null when it has none. */
export async function currentPush(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
  return (await registration?.pushManager?.getSubscription().catch(() => null)) ?? null;
}

/** Asks the person, then the browser. Call it from a tap. */
export async function subscribePush(pushKey: string): Promise<PushSubscription | PushProblem> {
  const problem = pushProblem(pushKey);
  if (problem) return problem;
  const answer = await Notification.requestPermission();
  // "default" means the question was closed without an answer.
  if (answer !== "granted") return answer === "denied" ? "blocked" : "failed";
  try {
    const registration = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const old = await registration.pushManager.getSubscription();
    // Details made with an older key no longer work.
    if (old && keyOf(old) !== pushKey) await old.unsubscribe();
    return await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: pushKey,
    });
  } catch {
    return "failed";
  }
}
function keyOf(subscription: PushSubscription) {
  const key = subscription.options.applicationServerKey;
  if (!key) return null;
  return btoa(String.fromCharCode(...new Uint8Array(key)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
