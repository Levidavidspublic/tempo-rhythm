import { FAKE_REPLIES } from "../fake-replies";

export const jobsReplies: Readonly<Record<string, string>> = {
  "tool:jobs-plan": JSON.stringify({
    steps: ["Look for useful details in your chats and sources", "Draft two small actions"],
  }),
  "tool:jobs-team": JSON.stringify({
    parts: [
      {
        handle: "conductor",
        part: "Put the stalls and the times in order",
        steps: ["Look for useful details in your chats and sources", "Put the steps in order"],
        missing: [],
      },
      {
        handle: "coach",
        part: "Check the plan for gaps and write to the neighbours",
        steps: ["Identify questions still to answer", "Write a draft message for you to review"],
        missing: [],
      },
    ],
  }),
  "tool:jobs-step": JSON.stringify({ result: "Check the soil first. Water only if it feels dry." }),
  "tool:jobs-merge": JSON.stringify({
    complete: true,
    body: "- Feel the top inch of soil.\n- Water the dry pots.",
  }),
};

Object.assign(FAKE_REPLIES, jobsReplies);
