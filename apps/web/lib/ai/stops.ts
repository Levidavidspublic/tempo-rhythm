/** Why an answer stopped before anything was sent, in the words of the setting, and where that setting is. */
export type Stop = { text: string; place: "accounts" | "aiKeys" | "controls"; setting?: string };

const keyStops = {
  day: { place: "accounts", text: "This key has reached its limit per day. Change it in Settings, Accounts, or ask again tomorrow." },
  month: { place: "accounts", text: "This key has reached its limit per month. Change it in Settings, Accounts." },
  paused: { place: "accounts", text: "This key is paused. You can start it again in Settings, Accounts." },
  untested: { place: "accounts", text: "This key changed since its last check. Check it in Settings, Accounts." },
  removed: { place: "aiKeys", text: "This key was removed or changed. Choose who answers in Settings, Who answers?" },
  /** Free: no key and no answer of Tempo, so no page offers one instead. */
  plan: { place: "accounts", setting: "PLAN", text: "Your plan doesn’t include answers with this key. See Settings, Accounts." },
  /** A plan that has Tempo's own answers, but no named keys. */
  named: { place: "accounts", text: "Your plan doesn’t include answers with this key. See Settings, Accounts." },
} as const satisfies Record<string, Stop>;

export type KeyStop = keyof typeof keyStops;
export const keyStop = (why: unknown): Stop | undefined =>
  typeof why === "string" && Object.hasOwn(keyStops, why) ? keyStops[why as KeyStop] : undefined;

/** The reason that an error carries, if it has one. */
export function stopOf(error: unknown): Stop | undefined {
  const stop = error && typeof error === "object" && "stop" in error ? (error.stop as Stop | undefined) : undefined;
  return stop && typeof stop.text === "string" ? stop : undefined;
}

/** Only what a screen needs, from an answer of the server. */
export function readStop(value: unknown): Omit<Stop, "text"> | undefined {
  if (!value || typeof value !== "object") return;
  const { place, setting } = value as Record<string, unknown>;
  if (place !== "accounts" && place !== "aiKeys" && place !== "controls") return;
  return { place, ...(typeof setting === "string" && /^[A-Z-]{1,60}$/.test(setting) && { setting }) };
}
export const placeOf = ({ place, setting }: Omit<Stop, "text">) => ({ place, ...(setting && { setting }) });
