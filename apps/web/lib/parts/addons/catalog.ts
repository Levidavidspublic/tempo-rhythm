export const groups = ["Routines", "Page templates", "Dashboards", "Coach ways", "Study sets", "Focus scenes"] as const;

// File format v1 uses permanent positions. Append only. Change the version to reorder.
export const shelf = [
  ["Leave the house", "Put keys by the door.", "Check what the weather calls for.", "Take a drink and your bag."],
  ["Come home", "Put keys in their spot.", "Change into something comfortable.", "Choose quiet or company."],
  ["Start a shift", "Check the handover.", "Pick the first small job.", "Choose a time to pause."],
  ["Close the kitchen", "Put cold food away.", "Clear one space for breakfast.", "Leave a clean cup out."],

  ["Prepare for a call", "What do I need to ask?", "What would help me follow along?", "What did we agree to do next?"],
  ["Meeting notes", "What changed?", "Who will do what?", "What needs a written reply?"],
  ["Compare two options", "What matters most to me?", "What does each choice cost in time and energy?", "What could I try before deciding?"],
  ["Return to a project", "Where did I stop?", "What is already working?", "What is the next visible move?"],

  ["Today at a glance", "One fixed time", "One flexible task", "One space for rest"],
  ["Waiting for replies", "Asked this week", "Ready to follow up", "Settled"],
  ["Energy board", "Easy to do seated", "Needs a clear stretch of time", "Could use another pair of hands"],
  ["Home board", "Running low", "Needs repair", "Ready to donate"],

  ["Help me start", "Ask what I can see in front of me.", "Offer two small starts.", "Wait for my choice."],
  ["Give me thinking time", "Ask just one question.", "Let me write a rough answer.", "Check what I meant before moving on."],
  ["Rehearse a boundary", "Ask what I want to decline.", "Suggest a short polite reply.", "Let me try my own version."],
  ["Explain in plain words", "Ask which word is unclear.", "Give one everyday example.", "Ask if a different example would help."],

  ["Recall a chapter", "Close the book and name one idea.", "Say it in your own words.", "Open the book and check one detail."],
  ["Learn a new term", "Write the word in parts.", "Match it to a familiar object or action.", "Use it in a sentence."],
  ["Practise a calculation", "Name what you need to find.", "Work one line at a time.", "Check if the size of the answer makes sense."],
  ["Read a diagram", "Find the key.", "Follow one line from start to finish.", "Describe what changed along the way."],

  ["Quiet desk", "Choose a comfortable light.", "Move spare papers out of sight.", "Keep one document open."],
  ["Shared office", "Choose a seat with less passing traffic.", "Set a signal for when you can talk.", "Pick a place to pause."],
  ["Focus on the move", "Find a stable place to sit.", "Open one saved item.", "Mark where to stop before your next change."],
  ["Work beside someone", "Agree on a quiet stretch.", "Say what each of you will start.", "Check in when the stretch ends."],
] as const;
