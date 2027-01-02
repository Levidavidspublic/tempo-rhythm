import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Rpc } from "../server/ops/connect";
import { accessRpc, keyed } from "./db";

export type Rotation = { accessToken: string; refreshToken: string };

// A process can disappear after the provider rotates but before the browser
// receives Set-Cookie. Only the original HTTP-only cookie and server together
// can open the short-lived reply. Never persist an admission decision.
export function handoff(token: string, db: Rpc = accessRpc) {
  const k = keyed("rotation", token);
  const key = Buffer.from(keyed("rotation-reply", token), "hex");
  return {
    id: k,
    async read(): Promise<Rotation | null> {
      const { sealed } = await db("session_retry", { k, u: null, v: null });
      if (typeof sealed !== "string") return null;
      const bytes = Buffer.from(sealed, "base64url");
      const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      cipher.setAuthTag(bytes.subarray(12, 28));
      const body = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
      const reply: Rotation = JSON.parse(body.toString());
      if (!reply.accessToken || !reply.refreshToken) throw Error("Unavailable");
      return reply;
    },
    async save(u: string, reply: Rotation) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(JSON.stringify(reply)), cipher.final()]);
      const v = Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
      await db("session_retry", { k, u, v });
    },
  };
}
