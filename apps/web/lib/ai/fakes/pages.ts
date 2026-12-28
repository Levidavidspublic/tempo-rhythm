// Canned AI replies for the pages area, used when AI_PROVIDER=fake.
// Key: `tool:pages-<name>`. Put `[[tool:pages-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const pagesReplies: Readonly<Record<string, string>> = {
  "tool:pages-draft": "## Garden\n\n- [ ] Label the pots\n",
};

Object.assign(FAKE_REPLIES, pagesReplies);
