import { expect, test } from "bun:test";
import { type Answer, type ChatError, createFlow } from "../../packages/core";

test("ask accepts a saved replay without a new intensity choice", async () => {
  const replay: Answer = {
    text: "Stored", replayed: true, saved: true, chatId: "chat", sources: [], artifact: null,
    meta: { model: "fake", intensity: "fast", byok: false },
  };
  const flow = createFlow(async () => Response.json(replay), "UTC");
  expect(await flow.ask({ text: "Read" })).toEqual(replay);
});

test("ask returns the consent requirement for a 409", async () => {
  const consent: ChatError = { code: "first_words", error: "Consent required" };
  const flow = createFlow(async () => Response.json(consent, { status: 409 }), "UTC");
  expect(await flow.ask({ text: "Read" })).toEqual(consent);
});
