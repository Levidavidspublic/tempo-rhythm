// Canned AI replies for the reach area, used when AI_PROVIDER=fake.
// Key: `tool:reach-<name>`. Put `[[tool:reach-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const reachReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, reachReplies);
