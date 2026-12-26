import { FAKE_REPLIES } from "../fake-replies";

export const jobsReplies: Readonly<Record<string, string>> = {
  "tool:jobs-plan": JSON.stringify({
    steps: ["Look for useful details in your chats and sources", "Draft two small actions"],
  }),
  "tool:jobs-step": JSON.stringify({ result: "Check the soil first. Water only if it feels dry." }),
  "tool:jobs-merge": JSON.stringify({
    complete: true,
    body: "- Feel the top inch of soil.\n- Water the dry pots.",
  }),
};

Object.assign(FAKE_REPLIES, jobsReplies);
