// Canned AI replies for the today area, used when AI_PROVIDER=fake.
// Key: `tool:today-<name>`. Put `[[tool:today-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const todayReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, todayReplies);
