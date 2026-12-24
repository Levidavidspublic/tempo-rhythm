// Canned AI replies for the updates area, used when AI_PROVIDER=fake.
// Key: `tool:updates-<name>`. Put `[[tool:updates-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const updatesReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, updatesReplies);
