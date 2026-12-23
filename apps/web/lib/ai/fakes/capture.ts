// Canned AI replies for the capture area, used when AI_PROVIDER=fake.
// Key: `tool:capture-<name>`. Put `[[tool:capture-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const captureReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, captureReplies);
