import { randomUUID } from "node:crypto";
import { binding } from "./test-site";
const ENDPOINT = "https://api.mistral.ai/v1/chat/completions";
const MODEL = "mistral-medium-3-5-26-04";
const LIMIT = 2_500_000;
const deny = () => {
  throw new Error("Preview inference closed");
};

type Hold = { p_operation: string; p_model: string; p_maximum: number };
async function reserve(hold: Hold) {
  const { roles, revision } = binding();
  if (process.env.TEST_SITE_OPEN_REVISION !== revision) return false;
  const { data, error } = await roles.admin.sdk.database.rpc("preview_reserve", hold);
  return !error && data === true;
}

// A permanent upper bound per dispatch, including every classifier. A failed
// response or a lost acknowledgement cannot release money to another worker.
export async function cappedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  hold = reserve,
  send: (url: string, init: RequestInit) => Promise<Response> = fetch,
  env: Record<string, string | undefined> = process.env
) {
  const raw = env.TEST_AI_MAX_MICRO_USD;
  if (
    env.TEST_AI_ENABLED !== "true" ||
    !raw ||
    !/^[1-9][0-9]{0,6}$/.test(raw) ||
    Number(raw) > LIMIT ||
    String(input) !== ENDPOINT ||
    init?.method !== "POST" ||
    typeof init.body !== "string" ||
    init.signal?.aborted ||
    env.TEMPO_AI_MODEL !== MODEL ||
    !env.MISTRAL_API_KEY ||
    new Headers(init.headers).get("authorization") !== "Bearer " + env.MISTRAL_API_KEY
  )
    return deny();

  const payload = JSON.parse(init.body);
  if (
    payload.model !== MODEL ||
    !Array.isArray(payload.messages) ||
    payload.messages.length > 21 ||
    payload.messages.some(
      (m: { role: string; content: string }) =>
        !["system", "assistant", "user"].includes(m.role) || typeof m.content !== "string"
    )
  )
    return deny();
  // Reconstruct the request. No tools, extra completions, alternate pricing or client overrides.
  const body = JSON.stringify({
    model: MODEL,
    messages: payload.messages.map(({ role, content }: { role: string; content: string }) => ({
      role,
      content,
    })),
    max_tokens: 512,
    stream: payload.stream === true,
    temperature: 0,
  });
  if (Buffer.byteLength(body) > 16384) return deny();
  if (
    (await hold({ p_operation: randomUUID(), p_model: MODEL, p_maximum: Number(raw) })) !== true ||
    init.signal?.aborted
  )
    return deny();
  return send(ENDPOINT, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: init.signal,
    headers: { "content-type": "application/json", authorization: "Bearer " + env.MISTRAL_API_KEY },
    body,
  });
}
