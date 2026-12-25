// Canned AI replies for the keys area, used when AI_PROVIDER=fake.
// Key: `tool:keys-<name>`. Put `[[tool:keys-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const keysReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, keysReplies);

const refusal = (status: number, message: string) => () => Response.json({ error: { message, code: status } }, { status });

/** How a provider answers the Test button, by the first word of an invented key. Same shapes as the real answers. */
const ANSWERS: Readonly<Record<string, () => Response>> = {
  right: () =>
    Response.json({
      id: "practice",
      object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content: "Hi" }, finish_reason: "length" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
  wrong: refusal(401, "Practice provider: incorrect API key provided."),
  model: refusal(404, "Practice provider: this model does not exist for you."),
  limit: refusal(429, "Practice provider: no quota left."),
  // These two say 200, and are still no yes.
  hidden: () => Response.json({ error: { message: "Practice provider: invalid API key.", type: "invalid_request_error" } }),
  half: () => new Response('{"id":"practice","choices":[{"index":0,"mess'),
  offline: () => {
    throw new TypeError("fetch failed");
  },
};

/**
 * The stand-in provider for a server that runs on the practice model. It never goes on the network.
 * Null for any other key: then the person is told that the key was not tried.
 */
export function practiceProvider(key: string): (() => Promise<Response>) | null {
  const word = /^tempo-practice-([a-z]+)-/.exec(key)?.[1];
  const answer = word && Object.hasOwn(ANSWERS, word) ? ANSWERS[word] : null;
  return answer ? async () => answer() : null;
}
