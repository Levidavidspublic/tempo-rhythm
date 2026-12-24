// Canned AI replies for the rooms area, used when AI_PROVIDER=fake.
// Key: `tool:rooms-<name>`. Put `[[tool:rooms-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const roomsReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, roomsReplies);
