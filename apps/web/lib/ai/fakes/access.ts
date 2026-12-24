// Canned AI replies for the access area, used when AI_PROVIDER=fake. It asks no model anything, so there are none.
import { FAKE_REPLIES } from "../fake-replies";

export const accessReplies: Readonly<Record<string, string>> = {};

Object.assign(FAKE_REPLIES, accessReplies);
