// The agent account's password, with Node's own scrypt. The password itself is never stored, logged or returned.
import { randomBytes, type ScryptOptions, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 15;
const R = 8;
const P = 3;
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 200;

const derive = (password: string, salt: Buffer, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, { ...options, maxmem: 128 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  );

export const usablePassword = (password: unknown): password is string =>
  typeof password === "string" && password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, { N, r: R, p: P });
  return ["scrypt", N, R, P, salt.toString("base64url"), key.toString("base64url")].join("$");
}

// Compared against when there is no such account, so both answers take as long.
let nobody: Promise<string> | undefined;

/** Null stands for an account that does not exist. It is as slow as a wrong password, and always false. */
export async function samePassword(password: string, stored: string | null): Promise<boolean> {
  nobody ??= hashPassword(randomBytes(32).toString("base64url"));
  const [kind, n, r, p, salt, key] = (stored ?? (await nobody)).split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const given = await derive(password, Buffer.from(salt, "base64url"), { N: Number(n), r: Number(r), p: Number(p) });
  return stored !== null && given.length === expected.length && timingSafeEqual(given, expected);
}
