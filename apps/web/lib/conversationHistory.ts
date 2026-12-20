export type HistoryMessageRole = "user" | "assistant" | "system";

export type HistoryMessage = {
  id: string;
  conversationId: string;
  role: HistoryMessageRole;
  content: string;
  createdAt: number;
};

export type HistoryConversation = {
  id: string;
  title: string;
  companionName: string;
  updatedAt: number;
  createdAt: number;
  messages: HistoryMessage[];
  deletedAt?: number;
};

export type HistoryConversationSearchResult = HistoryConversation & {
  matchingMessageCount: number;
};

export function isLiveConversation<T extends { deletedAt?: number }>(row: T): boolean {
  return row.deletedAt === undefined;
}

export function normalizeSearchQuery(query: string): string {
  return query.trim().toLocaleLowerCase();
}

export function filterHistoryConversations(
  conversations: HistoryConversation[],
  rawQuery: string,
): HistoryConversationSearchResult[] {
  const query = normalizeSearchQuery(rawQuery);

  return conversations.flatMap((conversation) => {
    if (!query) {
      return [{ ...conversation, matchingMessageCount: 0 }];
    }

    const titleMatches = conversation.title.toLocaleLowerCase().includes(query);
    const companionMatches = conversation.companionName.toLocaleLowerCase().includes(query);
    const matchingMessageCount = conversation.messages.reduce((count, message) => {
      return message.content.toLocaleLowerCase().includes(query) ? count + 1 : count;
    }, 0);

    if (titleMatches || companionMatches || matchingMessageCount > 0) {
      return [{ ...conversation, matchingMessageCount }];
    }

    return [];
  });
}

export function getConversationPreview(messages: HistoryMessage[]): string {
  const firstUserOrAssistantMessage = messages.find((message) => message.role !== "system");
  if (firstUserOrAssistantMessage) {
    return truncateText(firstUserOrAssistantMessage.content, 140);
  }

  return "No messages have been added to this thread yet.";
}

export function formatHistoryDate(timestamp: number): string {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
}

export function companionNameFromTechnique(technique: string | undefined): string {
  if (!technique) {
    return "Tempo companion";
  }

  return technique
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase() + part.slice(1))
    .join(" ");
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength - 3).trimEnd()}...`;
}

// --- Universal chat history (Tempo prototype P06) ---
// Pure helpers for the saved chats on the InsForge path (`chat_thread` in
// insforge/migrations/20261221035000_tempo-chat-history.sql). No React, no clock reads.

export type ChatThreadSummary = {
  id: string;
  title: string;
  updatedAt: number;
  archivedAt: number | null;
};

export type SavedTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  intensity?: string;
  byok: boolean;
  createdAt: number;
};

const CHAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isChatId(value: unknown): value is string {
  return typeof value === "string" && CHAT_ID.test(value);
}

function numberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return value !== null && value !== undefined && Number.isFinite(n) ? n : fallback;
}

/** Rows from `chat_thread` list/search, newest first. Rows without a valid id are dropped. */
export function parseThreadSummaries(input: unknown): ChatThreadSummary[] {
  if (!Array.isArray(input)) return [];
  const out: ChatThreadSummary[] = [];
  for (const row of input) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (!isChatId(r.id)) continue;
    const archived = r.archived_at ?? r.archivedAt;
    out.push({
      id: r.id,
      title: typeof r.title === "string" ? r.title : "",
      updatedAt: numberOr(r.updated_at ?? r.updatedAt, 0),
      archivedAt: archived === null || archived === undefined ? null : numberOr(archived, 0),
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Turns from `chat_thread` open, oldest first. Only user and assistant turns with text. */
export function parseSavedTurns(input: unknown): SavedTurn[] {
  if (!Array.isArray(input)) return [];
  const out: SavedTurn[] = [];
  for (const row of input) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (r.role !== "user" && r.role !== "assistant") continue;
    if (typeof r.content !== "string" || !r.content.trim()) continue;
    out.push({
      id: typeof r.id === "string" ? r.id : `m${out.length}`,
      role: r.role,
      content: r.content,
      model: typeof r.model === "string" ? r.model : undefined,
      intensity: typeof r.intensity === "string" ? r.intensity : undefined,
      byok: r.byok === true,
      createdAt: numberOr(r.created_at ?? r.createdAt, 0),
    });
  }
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

/** A new chat's title: the first non-empty line of the first message, cut to `max` characters. */
export function chatTitleFrom(text: string, max = 60): string {
  const line =
    text
      .split(/\r?\n/)
      .map((part) => part.replace(/\s+/g, " ").trim())
      .find(Boolean) ?? "";
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

/** Main list and Archived. Archived chats leave the main list; nothing is dropped. */
export function splitArchived<T extends { archivedAt: number | null }>(
  rows: readonly T[]
): { live: T[]; archived: T[] } {
  return {
    live: rows.filter((row) => row.archivedAt === null),
    archived: rows.filter((row) => row.archivedAt !== null),
  };
}
