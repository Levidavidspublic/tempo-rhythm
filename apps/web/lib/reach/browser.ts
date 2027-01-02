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

/** The same, and it throws when the browser cannot tell: "none" and "unknown" are not one answer. */
export async function findPush(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) ?? null;
}
/** This browser's push details, or null when it has none. */
export const currentPush = (): Promise<PushSubscription | null> => findPush().catch(() => null);

/** One change at a time in this browser, also across tabs. So no tab drops what another is just turning on. */
async function alone<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request("tempo-reach-push", work) : work();
}

/** Asks the person. Call it from a tap. Null means yes. */
export async function askPush(pushKey: string): Promise<PushProblem | null> {
  const problem = pushProblem(pushKey);
  if (problem) return problem;
  const answer = await Notification.requestPermission();
  // "default" means the question was closed without an answer.
  return answer === "granted" ? null : answer === "denied" ? "blocked" : "failed";
}

/** Turns this browser on and saves it for the signed-in person. `save` may throw. */
export function subscribePush(
  pushKey: string,
  save: (push: PushSubscriptionJSON) => Promise<unknown>
): Promise<PushProblem | null> {
  return alone(async () => {
    let push: PushSubscription;
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const old = await registration.pushManager.getSubscription();
      // Details made with an older key no longer work.
      if (old && keyOf(old) !== pushKey) await old.unsubscribe();
      push = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: pushKey,
      });
    } catch {
      return "failed";
    }
    await save(push.toJSON());
    return null;
  });
}

/** Turns this browser off. When the browser cannot tell or the server cannot be told, nothing changes and the person can try again. */
export function stopPush(drop: (push: PushSubscriptionJSON) => Promise<unknown>): Promise<void> {
  return alone(async () => {
    const push = await findPush();
    if (!push) return;
    await drop(push.toJSON());
    await push.unsubscribe();
  });
}

/**
 * Does this browser get the messages of the signed-in person? When it is still set to someone else, it is turned
 * off here and on the server. Throws when the browser or `mine` cannot tell, and then nothing changes.
 */
export function checkPush(
  mine: (endpoint: string) => Promise<boolean>,
  drop: (push: PushSubscriptionJSON) => Promise<unknown>
): Promise<boolean> {
  return alone(async () => {
    const push = await findPush();
    if (!push) return false;
    if (await mine(push.endpoint)) return true;
    // Here first: from now on nothing arrives, even if the server cannot be told.
    await push.unsubscribe();
    await drop(push.toJSON()).catch(() => {});
    return false;
  });
}
function keyOf(subscription: PushSubscription) {
  const key = subscription.options.applicationServerKey;
  if (!key) return null;
  return btoa(String.fromCharCode(...new Uint8Array(key)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
