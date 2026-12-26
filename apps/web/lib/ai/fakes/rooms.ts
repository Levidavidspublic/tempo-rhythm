// Canned AI replies for the rooms area, used when AI_PROVIDER=fake.
// Key: `tool:rooms-<name>`. Put `[[tool:rooms-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

export const roomsReplies: Readonly<Record<string, string>> = {
  "tool:rooms-template": "Write: Dear {name}, thank you for coming.",
  "tool:rooms-write": JSON.stringify({
    text: "I drafted a line for the garden plan.",
    call: { path: "tools.paper.append", value: "Plant two rows of peas." },
  }),
  "tool:rooms-read": JSON.stringify({
    text: "I checked the planting notes.",
    call: { path: "tools.paper.find", value: "peas" },
  }),
};

Object.assign(FAKE_REPLIES, roomsReplies);
