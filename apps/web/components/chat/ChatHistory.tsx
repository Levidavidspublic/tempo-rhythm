"use client";
// Universal chat history (contract P06): newest first, search by title and message text,
// reopen, archive and bring back. Archived chats sit under "Archived". Nothing is deleted here.
// Layout follows the chat-list references in the universal chat spec; the look is Tempo's own classes.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { dayDividerLabel, threadDateLabel, threadTitle, withDayDividers } from "@/lib/coach-threads";
import type { ChatThreadSummary } from "@/lib/conversationHistory";

export type ChatHistoryProps = {
  storageKey?: string;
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
  storageKey?: string;
  chat: ChatThreadSummary;
  active: boolean;
  now: number;
  actionLabel: string;
  onOpen: () => void;
  onAction: () => void;
};

export function shortName(name: string) {
  const words = name.trim().split(/\s+/);
  if (words.at(-1)?.endsWith("…")) words.pop();
  return words.slice(0, 5).join(" ") || "New chat";
}

function ChatRow({ storageKey, chat, active, now, actionLabel, onOpen, onAction }: RowProps) {
  const { t, lang } = useLocale();
  const nameId = useId();
  const key = `${storageKey}:name:${chat.id}`;
  const [alias, rename] = useState(() => {
    try {
      return storageKey ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  });
  const [editing, edit] = useState(false);
  const [failed, warn] = useState(false);
  const original = threadTitle(chat.title, t("uc.untitled"));
  const title = alias || (storageKey ? shortName(original) : original);
  if (editing)
    return (
      <li>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = shortName(String(new FormData(e.currentTarget).get("name") ?? ""));
            if (!name) return;
            try {
              localStorage.setItem(key, name);
              rename(name);
              edit(false);
              warn(false);
            } catch {
              warn(true);
            }
          }}
        >
          <label htmlFor={nameId}>
            Chat name on this device (up to five words)
            <Input
              id={nameId}
              name="name"
              dir="auto"
              required
              maxLength={80}
              defaultValue={title}
            />
          </label>
          <p>Search still uses the original words.</p>
          {failed && <p role="alert">This browser couldn’t save that name.</p>}
          <div className="line">
            <Button type="submit">Save name</Button>
            <Button type="button" onClick={() => edit(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </li>
    );
  return (
    <li
      data-component="ChatHistoryRow"
      data-chat-id={chat.id}
      style={{ display: "flex", alignItems: "center", gap: "var(--tp-space-2, 8px)", minWidth: 0 }}
    >
      <Button
        variant="ghost"
        type="button"
        className="tp-btn tp-btn--ghost tp-btn--sm"
        aria-current={active ? "true" : undefined}
        title={alias || original}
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

            whiteSpace: "normal",
            overflowWrap: "anywhere",
          }}
        >
          {title}
        </span>
        {!storageKey && <span className="tp-xs tp-muted">
          {threadDateLabel(chat.updatedAt, now, lang, { yesterday: t("uc.yesterday") })}
        </span>}
      </Button>
      {storageKey && (
        <Button
          type="button"
          variant="ghost"
          aria-label={`Rename: ${title}`}
          onClick={() => edit(true)}
        >
          Rename
        </Button>
      )}
      <Button
        variant="ghost"
        type="button"
        className="tp-btn tp-btn--ghost tp-btn--sm"
        aria-label={`${actionLabel}: ${title}`}
        onClick={onAction}
        style={{ flex: "0 0 auto" }}
      >
        {actionLabel}
      </Button>
    </li>
  );
}

export function ChatHistory(props: ChatHistoryProps) {
  const { t } = useLocale();
  const id = useId();
  const { chats, archived, query, activeId, now, loading, error } = props;
  const [count, more] = useState(12);
  const [old, older] = useState(12);
  const [expanded, toggle] = useState(false);
  const lastList = useRef<Element | null>(null);
  useLayoutEffect(() => {
    lastList.current?.querySelector<HTMLButtonElement>("[data-chat-id]:last-child button[title]")?.focus();
    lastList.current = null;
  }, [count, old]);
  const searching = query.trim().length > 0;
  function rows(list: readonly ChatThreadSummary[], count: number, archive: boolean) {
    const chats = list.slice(0, count).map((chat) => ({ ...chat, createdAt: chat.updatedAt }));
    return withDayDividers(chats, now).map((item) => {
      if (item.type === "day") {
        return props.storageKey ? (
          <li className="coach-day" key={item.key}>
            <h3>{dayDividerLabel(item, "en", { today: "Today", yesterday: "Yesterday" }, now)}</h3>
          </li>
        ) : null;
      }
      const chat = item.message;
      return (
        <ChatRow
          key={chat.id}
          storageKey={props.storageKey}
          chat={chat}
          active={chat.id === activeId}
          now={now}
          actionLabel={archive ? t("uc.unarchive") : t("uc.archive")}
          onOpen={() => props.onOpen(chat.id)}
          onAction={() => archive ? props.onUnarchive(chat.id) : props.onArchive(chat.id)}
        />
      );
    });
  }
  const cap = !searching && !loading && !error && <p>Search finds older chats.</p>;
  return (
    <nav
      className="tp-chat-history"
      data-component="ChatHistory"
      aria-labelledby={`${id}-title`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--tp-space-2, 8px)",
        minWidth: 0,
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
      >
        <h2 id={`${id}-title`} className="tp-small" style={{ margin: 0 }}>
          {t("uc.history")}
        </h2>
        {!props.storageKey && (
          <Button variant="ghost" type="button" className="tp-btn tp-btn--sm" onClick={props.onNew}>
            {t("uc.newChat")}
          </Button>
        )}
      </div>
      <label className="tp-sr-only" htmlFor={`${id}-search`}>
        {t("uc.search")}
      </label>
      <Input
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
          {rows(chats, count, false)}
        </ul>
      )}
      {count < chats.length && (
        <Button variant="ghost" onClick={(event) => {
          if (count + 12 >= chats.length) lastList.current = event.currentTarget.previousElementSibling;
          more(count + 12);
        }}>
          Older
        </Button>
      )}
      {chats.length === 200 && count >= 200 && cap}
      <div data-component="ChatHistoryArchived">
        <Button
          variant="ghost"
          aria-expanded={expanded || searching}
          onClick={() => toggle(!expanded)}
        >
          {t("uc.archived")} ({archived.length})
        </Button>
        <div hidden={!expanded && !searching}>
          {archived.length === 0 ? (
            <p className="tp-xs tp-muted">{t("uc.archivedEmpty")}</p>
          ) : (
            <ul
              data-list="archived"
              style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}
            >
              {rows(archived, old, true)}
            </ul>
          )}
          {old < archived.length && (
            <Button variant="ghost" onClick={(event) => {
              if (old + 12 >= archived.length) lastList.current = event.currentTarget.previousElementSibling;
              older(old + 12);
            }}>
              Older
            </Button>
          )}
          {archived.length === 200 && old >= 200 && cap}
        </div>
      </div>
    </nav>
  );
}
