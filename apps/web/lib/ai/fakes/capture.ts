// Canned AI replies for the capture area, used when AI_PROVIDER=fake.
// Key: `tool:capture-<name>`. Put `[[tool:capture-<name>]]` in the system message to get that reply.
import { FAKE_REPLIES } from "../fake-replies";

/** The messy text that the canned split answers. Tests and the walk type exactly this. */
export const messyText = `ok so the kitchen repaint, need to buy masking tape today and measure the wall
dentist tuesday 15:30 dont forget
Pottery class website - write the welcome page, like 25 min. also ask Noor for photos tomorrow
idea: glaze colours could be named after teas
garden: order seeds before friday
blue thing???`;

export const captureReplies: Readonly<Record<string, string>> = {
  "tool:capture-split": JSON.stringify({
    items: [
      { kind: "task", title: "Buy masking tape", quote: "need to buy masking tape today", project: "kitchen repaint", day: "today", priority: "high", energy: "low", confidence: 0.95 },
      { kind: "task", title: "Measure the wall", quote: "measure the wall", project: "kitchen repaint", day: "today", confidence: 0.9 },
      { kind: "event", title: "Dentist", quote: "dentist tuesday 15:30", day: "tuesday", start: "15:30", confidence: 0.95 },
      { kind: "task", title: "Write the welcome page", quote: "write the welcome page, like 25 min", project: "Pottery class website", minutes: 25, confidence: 0.9 },
      { kind: "task", title: "Ask Noor for photos", quote: "ask Noor for photos tomorrow", project: "Pottery class website", day: "tomorrow", confidence: 0.9 },
      { kind: "note", title: "Glaze colours named after teas", quote: "glaze colours could be named after teas", confidence: 0.85 },
      { kind: "task", title: "Order seeds", quote: "order seeds before friday", project: "garden", due: "friday", confidence: 0.9 },
      { kind: "event", title: "Checkup", quote: "Checkup 5 January at 10:00", day: "2027-01-05", start: "10:00", confidence: 1 },
      { kind: "event", title: "Checkup", quote: "Checkup 12 January all day", day: "2027-01-12", confidence: 1 },
      { kind: "task", title: "Blue thing", quote: "blue thing", confidence: 0.2 },
      { kind: "task", title: "Something nobody wrote", quote: "words that are not in the text", confidence: 0.99 },
    ],
  }),
  "tool:capture-break-down": JSON.stringify({
    steps: [
      { text: "Put the tape measure on the table", minutes_low: 1, minutes_high: 2 },
      { text: "Measure the width and write it down", minutes_low: 3, minutes_high: 5 },
      { text: "Measure the height and write it down", minutes_low: 3, minutes_high: 5 },
    ],
    first_tiny_step: "Put the tape measure on the table",
  }),
};

Object.assign(FAKE_REPLIES, captureReplies);
