// Canned AI replies for the guide area, used when AI_PROVIDER=fake.
// Key: `tool:guide-<name>`. Put `[[tool:guide-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const guideReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, guideReplies);
