// Canned AI replies for the keys area, used when AI_PROVIDER=fake.
// Key: `tool:keys-<name>`. Put `[[tool:keys-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const keysReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, keysReplies);
