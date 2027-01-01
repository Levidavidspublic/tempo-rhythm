import { Check, MessageSquare } from "lucide-react";
import { useState } from "react";
import { Coach } from "./Coach";
import { Memories } from "./Memory";
import { Nags } from "./Reach";
import { AtWords } from "../parts/links/Door";
import { Button, Empty, To, useFlow } from "./ui";
import "./areas/history.css";

export { crisis } from "./Coach";
export { candidates } from "./Memory";

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function Personal() {
  const { screen, rows, cal, id: chosen } = useFlow();
  const [id, set] = useState(screen === "history" ? chosen : "");
  if (screen === "coach") return <Coach />;
  if (screen === "nags") return <Nags />;
  if (screen !== "history") return <Memories />;
  const messages = rows.messages
    .filter((m) => m.conversationId === id)
    .sort((a, b) => a.createdAt - b.createdAt);
  const selected = rows.conversations.find((c) => c._id === id);
  return (
    <>
      <To screen="coach" />
      {!rows.conversations.length ? (
        <Empty>Start a conversation in Coach to see it here.</Empty>
      ) : (
        <div className="history-layout">
          <div>
            <h2>Conversations</h2>
            <div className="history-list">
              {rows.conversations.map((c) => (
                <Button
                  key={c._id}
                  className="text"
                  aria-pressed={id === c._id}
                  onClick={() => set(c._id)}
                >
                  {id === c._id ? <Check aria-hidden /> : <MessageSquare aria-hidden />}
                  <bdi>{c.title || "Conversation"}</bdi>
                </Button>
              ))}
            </div>
          </div>
          <div className="stack">
            {!selected ? (
              <Empty>Choose a conversation to read its messages.</Empty>
            ) : (
              <>
                <h2><bdi>{selected.title || "Conversation"}</bdi></h2>
                {!messages.length && <Empty>No messages yet. Choose another conversation or open Coach.</Empty>}
                {messages.map((m) => (
                  <article key={m._id}>
                    <small>
                      {m.role === "user" ? "You" : m.role === "assistant" ? "Coach" : "System"}
                      {" · "}
                      <time dateTime={new Date(m.createdAt).toISOString()}>
                        {date.format(new Date(cal.date(m.createdAt)))} · {cal.time(m.createdAt)}
                      </time>
                    </small>
                    <p dir="auto" className="whitespace-pre-wrap">{m.role === "user" && m.content ? <AtWords text={m.content} /> : m.content}</p>
                  </article>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
