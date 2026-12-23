// Canned AI replies for the jobs area, used when AI_PROVIDER=fake.
// Key: `tool:jobs-<name>`. Put `[[tool:jobs-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const jobsReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, jobsReplies);
