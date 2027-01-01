// The box about the age on the sign-in page, remembered on this device for the last address it was ticked for. It is
// written for every address that asked for a code, with an account or without, so it says nothing about accounts.
// A cookie, because every chosen sign-out goes through the server (signOutInsforge), which clears it there.
export const AGE_TICK = "tempo-age-tick";
const DAYS = 90;

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
/** Never the address itself, and another value on each device. */
async function fingerprint(address: string, salt: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt} ${address}`))));
}
function write(value: string, seconds: number) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: Safari and Firefox have had no cookieStore for long
  document.cookie = `${AGE_TICK}=${value}; Path=/; Max-Age=${seconds}; SameSite=Lax${secure}`;
}

/** A browser that keeps nothing asks again. That is all. */
export async function rememberTick(address: string): Promise<void> {
  try {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    write(`${salt}.${await fingerprint(address, salt)}`, DAYS * 24 * 60 * 60);
  } catch {
    // It is asked next time.
  }
}
export async function tickedBefore(address: string): Promise<boolean> {
  try {
    const [, salt, kept] = new RegExp(`(?:^|; )${AGE_TICK}=([\\da-f]{32})\\.([\\da-f]{64})(?:;|$)`).exec(document.cookie) ?? [];
    return !!salt && (await fingerprint(address, salt)) === kept;
  } catch {
    return false;
  }
}
export function forgetTick(): void {
  try {
    write("", 0);
  } catch {
    // Nothing could be kept either.
  }
}
