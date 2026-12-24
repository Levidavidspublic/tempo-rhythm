"use client";
// Universal chat history (contract P06): newest first, search by title and message text,
// reopen, archive and bring back. Archived chats sit under "Archived". Nothing is deleted here.
// Layout follows the chat-list references in the universal chat spec; the look is Tempo's own classes.
import { useId } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { threadDateLabel, threadTitle } from "@/lib/coach-threads";
import type { ChatThreadSummary } from "@/lib/conversationHistory";

export type ChatHistoryProps = {
  chats: readonly ChatThreadSummary[];
  archived: readonly ChatThreadSummary[];
  query: string;
  activeId: string | null;
  now: number;
  loading?: boolean;
  error?: string | null;
  onQuery: (q: string) => void;
  onOpen: (id: string) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  onNew: () => void;
};

type RowProps = {
  chat: ChatThreadSummary;
  active: boolean;
  now: number;
  actionLabel: string;
  onOpen: () => void;
  onAction: () => void;
};

function ChatRow({ chat, active, now, actionLabel, onOpen, onAction }: RowProps) {
  const { t, lang } = useLocale();
  const title = threadTitle(chat.title, t("uc.untitled"));
  return (
    <li
      data-component="ChatHistoryRow"
      data-chat-id={chat.id}
      style={{ display: "flex", alignItems: "center", gap: "var(--tp-space-2, 8px)", minWidth: 0 }}
    >
      <button
        type="button"
        className="tp-btn tp-btn--ghost tp-btn--sm"
        aria-current={active ? "true" : undefined}
        title={title}
        onClick={onOpen}
        style={{
          flex: "1 1 auto",
          minWidth: 0,
          height: "auto",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 2,
          textAlign: "start",
          fontWeight: active ? 600 : undefined,
        }}
      >
        <span
          dir="auto"
          style={{
            maxWidth: "100%",
            overflow: "hidden",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            whiteSpace: "normal",
            overflowWrap: "anywhere",
          }}
        >
          {title}
        </span>
        <span className="tp-xs tp-muted">
          {threadDateLabel(chat.updatedAt, now, lang, { yesterday: t("uc.yesterday") })}
        </span>
      </button>
      <button
        type="button"
        className="tp-btn tp-btn--ghost tp-btn--sm"
        aria-label={`${actionLabel}: ${title}`}
        onClick={onAction}
        style={{ flex: "0 0 auto" }}
      >
        {actionLabel}
      </button>
    </li>
  );
}

export function ChatHistory(props: ChatHistoryProps) {
  const { t } = useLocale();
  const id = useId();
  const { chats, archived, query, activeId, now, loading, error } = props;
  const searching = query.trim().length > 0;
  return (
    <nav
      className="tp-chat-history"
      data-component="ChatHistory"
      aria-labelledby={`${id}-title`}
      style={{ display: "flex", flexDirection: "column", gap: "var(--tp-space-2, 8px)", minWidth: 0 }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h2 id={`${id}-title`} className="tp-small" style={{ margin: 0 }}>
          {t("uc.history")}
        </h2>
        <button type="button" className="tp-btn tp-btn--sm" onClick={props.onNew}>
          {t("uc.newChat")}
        </button>
      </div>
      <label className="tp-sr-only" htmlFor={`${id}-search`}>
        {t("uc.search")}
      </label>
      <input
        id={`${id}-search`}
        className="tp-input tp-small"
        type="search"
        dir="auto"
        value={query}
        placeholder={t("uc.searchHint")}
        onChange={(event) => props.onQuery(event.target.value)}
      />
      {error ? (
        <p role="alert" className="tp-small" style={{ color: "var(--tp-danger)" }}>
          {error}
        </p>
      ) : null}
      {loading ? <p className="tp-xs tp-muted">{t("uc.loadingChats")}</p> : null}
      {chats.length === 0 && error ? null : chats.length === 0 && !loading ? (
        <p className="tp-xs tp-muted">{searching ? t("uc.noMatches") : t("uc.noChats")}</p>
      ) : (
        <ul
          data-list="live"
          style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}
        >
          {chats.map((chat) => (
            <ChatRow
              key={chat.id}
              chat={chat}
              active={chat.id === activeId}
              now={now}
              actionLabel={t("uc.archive")}
              onOpen={() => props.onOpen(chat.id)}
              onAction={() => props.onArchive(chat.id)}
            />
          ))}
        </ul>
      )}
      <details data-component="ChatHistoryArchived" open={searching && archived.length > 0}>
        <summary className="tp-small">
          {t("uc.archived")} ({archived.length})
        </summary>
        {archived.length === 0 ? (
          <p className="tp-xs tp-muted">{t("uc.archivedEmpty")}</p>
        ) : (
          <ul
            data-list="archived"
            style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}
          >
            {archived.map((chat) => (
              <ChatRow
                key={chat.id}
                chat={chat}
                active={chat.id === activeId}
                now={now}
                actionLabel={t("uc.unarchive")}
                onOpen={() => props.onOpen(chat.id)}
                onAction={() => props.onUnarchive(chat.id)}
              />
            ))}
          </ul>
        )}
      </details>
    </nav>
  );
}
