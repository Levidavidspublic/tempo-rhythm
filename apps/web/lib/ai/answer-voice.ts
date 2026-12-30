import { reasonFor, whole, type Send } from "./byok";
import { available } from "./answers";
import type { Endpoint } from "./provider";

/** Google speech generation returns one base64 WAV. Never send provider diagnostics to the page. */
export async function voiceAudio(ep: Endpoint, model: string, text: string, send: Send = fetch) {
  if (ep.provider !== "google" || !available("voice", ep.provider).includes(model)) return { reason: "model" };
  try {
    const response = await send("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", "x-goog-api-key": ep.apiKey },
      body: JSON.stringify({
        model, input: [{ type: "user_input", content: [{ type: "text", text }] }],
        response_format: { type: "audio" }, generation_config: { speech_config: [{ voice: "Kore" }] },
        store: false,
      }),
    });
    if (!response.ok) return { reason: reasonFor(response.status, "") };
    const value = JSON.parse(await whole(response, 8_000_000) ?? "{}");
    for (const step of value.steps ?? []) {
      if (step.type !== "model_output") continue;
      for (const part of step.content ?? []) {
        if (part.type !== "audio" || typeof part.data !== "string") continue;
        const wav = Buffer.from(part.data, "base64");
        if (wav.toString("ascii", 0, 4) === "RIFF" && wav.toString("ascii", 8, 12) === "WAVE")
          return { audio: wav.toString("base64") };
      }
    }
    return { reason: "unclear" };
  } catch {
    return { reason: "unreachable" };
  }
}
