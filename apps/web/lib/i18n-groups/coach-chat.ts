/**
 * /coach chat polish (Kitchen, owner-approved): the chats column (new chat, search, delete), the
 * starter cards in an empty chat, Copy under a reply, the suggested follow-ups, the day dividers
 * and the waiting line.
 *
 * A starter or follow-up is sent as the person's own message, in the language on screen.
 */
export const en = {
  "cc.chats": "Chats",
  "cc.closeChats": "Close chats",
  "cc.newChat": "New chat",
  "cc.untitled": "New chat",
  "cc.loadingChats": "Loading your chats.",
  "cc.noChats": "No chats yet.",
  "cc.search": "Search all chats",
  "cc.searchPh": "Search your chats",
  "cc.searchHint": "Type 2 or more letters to search.",
  "cc.searching": "Searching…",
  "cc.clearSearch": "Clear search",
  // Counts: ".one" for exactly 1, ".many" ({n}) for every other number.
  "cc.results.one": "1 chat matches",
  "cc.results.many": "{n} chats match",
  "cc.results.none": "No chats match that. Try other words.",
  "cc.delete": "Delete chat: {title} ({date})",
  "cc.confirm": "Delete this chat? It can't be undone.",
  "cc.confirmYes": "Delete",
  "cc.confirmNo": "Keep it",
  "cc.deleting": "Deleting…",
  "cc.deleted": "Chat deleted.",
  "cc.deleteError": "That didn't delete. Try again in a moment.",
  "cc.newError": "A new chat didn't open. Try again in a moment.",
  "cc.threadError": "This chat didn't load. Pick another chat, or reload the page.",
  "cc.today": "Today",
  "cc.yesterday": "Yesterday",
  "cc.startTitle": "Where would you like to start?",
  "cc.starter.plan": "Plan my day",
  "cc.starter.planHint": "Pick what matters and fit it to the time you have.",
  "cc.starter.dump": "Untangle my brain dump",
  "cc.starter.dumpHint": "Turn a messy list into a few clear next steps.",
  "cc.starter.stuck": "I can't get started",
  "cc.starter.stuckHint": "Find one tiny first step together.",
  "cc.starter.vent": "Just vent",
  "cc.starter.ventHint": "Say how it is. No plan needed.",
  "cc.followLabel": "Suggested replies",
  "cc.follow.smaller": "Break it into smaller steps",
  "cc.follow.first": "What should I do first?",
  "cc.follow.tomorrow": "Move this to tomorrow",
  "cc.copy": "Copy",
  "cc.copied": "Copied",
  "cc.copyError": "Couldn't copy. You can select the text instead.",
  "cc.working": "Working on your answer…",
  "cc.workingWeb": "Web search is on, so this can take a little longer.",
} as const;

export const he = en;
