// Fake AI provider (TRD §4.1). Deterministic, never calls the network, costs $0.
// Chosen when AI_PROVIDER=fake or NODE_ENV=test.
import {
  FAKE_DEFAULT_REPLY,
  fakeCitedReply,
  fakeReplyFor,
  findFakeTag,
  withFakeArtifact,
} from "./fake-replies";
import { fakeDayReply, fakeMemoryReply } from "./fakes/coach";
import type { ChatInput, ChatOutput } from "./provider";

export const EMBED_DIM = 1024;

function roughTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function fakeChat(input: ChatInput): ChatOutput {
  if (input.signal?.aborted) throw new DOMException("Stopped", "AbortError");
  const tag = findFakeTag(input.messages);
  const text = tag
    ? fakeReplyFor(tag)
    : withFakeArtifact(
        fakeDayReply(input.messages) ?? fakeMemoryReply(input.messages) ?? fakeCitedReply(input.messages) ?? FAKE_DEFAULT_REPLY,
        input.messages
      );
  const prompt = input.messages.map((m) => m.content).join("\n");
  return {
    text,
    model: input.model ?? "fake",
    provider: "fake",
    tokensIn: roughTokens(prompt),
    tokensOut: roughTokens(text),
    costUsd: 0,
    byok: false,
    intensityApplied: true,
    priceKnown: true,
  };
}

/** FNV-1a 32-bit hash, used as a seed so the same text gives the same vector. */
function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h || 1;
}

/** Fixed unit vectors of length 1,024 (TRD §3.6: tests never call an embedding API). */
export function fakeEmbed(texts: readonly string[]): number[][] {
  return texts.map((text) => {
    let x = seedOf(text);
    const v: number[] = new Array(EMBED_DIM);
    let norm = 0;
    for (let i = 0; i < EMBED_DIM; i++) {
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      const n = x / 0xffffffff - 0.5;
      v[i] = n;
      norm += n * n;
    }
    const scale = norm > 0 ? 1 / Math.sqrt(norm) : 0;
    return v.map((n) => n * scale);
  });
}
