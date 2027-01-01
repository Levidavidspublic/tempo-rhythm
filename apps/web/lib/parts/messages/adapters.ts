import { createHmac, timingSafeEqual } from "node:crypto";
import type { Adapter, Channel } from "./contract";

type Env = Record<string, string | undefined>;
function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function post(url: string, data: object, headers: Record<string, string>) {
  const result = await fetch(url, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6000),
    headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data),
  });
  if (!result.ok) throw Error("Delivery failed");
}

/** The mail gateway verifies the envelope sender and supplies plain text and a stable event id. */
export function adapter(channel: Channel, env: Env = process.env): Adapter | null {
  if (channel === "mail") {
    const { TEMPO_MAIL_ADDRESS: address, TEMPO_MAIL_URL: url, TEMPO_MAIL_SIGNING_KEY: key,
      TEMPO_MAIL_API_KEY: token } = env;
    if (!address || !key || !token || !url?.startsWith("https://")) return null;
    return {
      address, channel,
      read(headers, raw) {
        const time = headers.get("x-tempo-time") ?? "";
        if (!/^\d{10}$/.test(time) || Math.abs(Date.now()/1000 - Number(time)) > 300) return null;
        const mac = createHmac("sha256", key).update(time + "." + raw).digest("hex");
        if (!same(mac, headers.get("x-tempo-signature") ?? "")) return null;
        const { id, from, to, verified, subject = "", text = "" } = JSON.parse(raw);
        if (typeof subject !== "string" || typeof text !== "string" ||
          verified !== true || to !== address || typeof from !== "string" || from.length > 254 ||
          !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(from) || typeof id !== "string" || !id || id.length > 256) return null;
        return { id, destination: from, subject, text };
      },
      send: ({ id, destination, text }) => post(url, { from: address, to: destination, text }, {
        authorization: "Bearer " + token, "idempotency-key": id,
      }),
    };
  }
  const { TEMPO_TELEGRAM_BOT: address, TEMPO_TELEGRAM_TOKEN: token, TEMPO_TELEGRAM_SECRET: secret } = env;
  if (!address || !token || !secret) return null;
  return {
    channel, address,
    read(headers, raw) {
      if (!same(secret, headers.get("x-telegram-bot-api-secret-token") ?? "")) return null;
      const { message: original, edited_message: edit, update_id: id } = JSON.parse(raw);
      if (!Number.isSafeInteger(id)) return null;
      const message = edit ?? original;
      if (!message) return { ignored: true };
      if (message?.chat?.type !== "private" || message.from?.is_bot !== false ||
        !Number.isSafeInteger(message.chat.id) || message.from.id !== message.chat.id) return null;
      const text = message.text ?? message.caption;
      return { id: String(id), destination: String(message.chat.id), edited: !!edit,
        text: typeof text === "string" ? text : "" };
    },
    send: ({ destination, text }) => post("https://api.telegram.org/bot" + token + "/sendMessage",
      { chat_id: destination, text, protect_content: true }, {}),
  };
}
