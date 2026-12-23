// Canned AI replies for the coach area, used when AI_PROVIDER=fake.
// Key: `tool:coach-<name>`. Put `[[tool:coach-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const coachReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, coachReplies);
