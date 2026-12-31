export type Looks = {
  theme: "system" | "dark" | "light";
  largerType: boolean;
  friendlyLetters: boolean;
  extraSpacing: boolean;
  lessMotion: boolean;
  warmPaper: boolean;
  saveSound: boolean;
  highContrast: boolean;
  speechRate: number;
  replyLength: "short" | "long";
  questionLimit: number;
  dial: number;
};

export const defaults: Looks = {
  theme: "system", largerType: false, friendlyLetters: false, extraSpacing: false,
  lessMotion: false, warmPaper: false, saveSound: false, highContrast: false,
  speechRate: 1, replyLength: "short", questionLimit: 1, dial: 5,
};

export function valid(value: unknown): value is Looks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Looks;
  return Object.keys(v).length === Object.keys(defaults).length &&
    Object.entries(defaults).every(([key, example]) =>
      Object.hasOwn(v, key) && typeof Reflect.get(v, key) === typeof example) &&
    ["system", "dark", "light"].includes(v.theme) && ["short", "long"].includes(v.replyLength) &&
    [0.75, 1, 1.25, 1.5].includes(v.speechRate) &&
    Number.isInteger(v.dial) && v.dial >= 0 && v.dial <= 10 &&
    Number.isInteger(v.questionLimit) && v.questionLimit >= 0 && v.questionLimit <= 3;
}

// The Coach belongs to the account. Only reading, colours and sound can be local.
export type Device = Omit<Looks, "dial" | "replyLength" | "questionLimit">;
export function deviceOf(value: Looks): Device {
  const { theme, largerType, friendlyLetters, extraSpacing, lessMotion, warmPaper, saveSound, highContrast, speechRate } = value;
  return { theme, largerType, friendlyLetters, extraSpacing, lessMotion, warmPaper, saveSound, highContrast, speechRate };
}

export function deviceKey(uid: string) {
  return "tempo:looks:v1:" + uid;
}

export function readDevice(uid: string, storage: Pick<Storage, "getItem">): Device | null {
  try {
    const value = JSON.parse(storage.getItem(deviceKey(uid)) ?? "null");
    if (value && Object.keys(value).length === Object.keys(deviceOf(defaults)).length &&
      Object.keys(value).every(key => Object.hasOwn(deviceOf(defaults), key)) &&
      valid({ ...defaults, ...value })) return value;
  } catch {
    // Invalid or unavailable storage cannot silently opt someone into local settings.
  }
  return null;
}

export function example(v: Looks) {
  const first = v.dial <= 3 ? "You can start with one small step." :
    v.dial >= 7 ? "Open your notebook." : "Let’s start with your notebook.";
  const detail = v.replyLength === "long" ? " Write just the title. You can leave the rest for later." : "";
  return first + detail + [" What feels possible?", " Would a timer help?", " Want a reminder?"].slice(0, v.questionLimit).join("");
}

export function coachStyle(v: Looks) {
  const size = v.replyLength === "short" ? "Keep replies to one or two short sentences." : "Give more detail in short paragraphs.";
  return size + " " + (v.questionLimit === 0 ? "Ask no questions." : "Ask at most " + v.questionLimit + " question(s) per reply.") +
    " Safety, crisis help and required confirmation always come first.";
}
