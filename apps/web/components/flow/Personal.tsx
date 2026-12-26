import { useState } from "react";
import { Coach } from "./Coach";
import { Memories } from "./Memory";
import { Nags } from "./Reach";
import { Button, Empty, To, useFlow } from "./ui";

export { crisis } from "./Coach";
export { candidates } from "./Memory";

export function Personal() {
  const { screen, rows } = useFlow();
  const [id, set] = useState("");
  if (screen === "coach") return <Coach />;
  if (screen === "nags") return <Nags />;
  if (screen !== "history") return <Memories />;
  const messages = rows.messages
    .filter((m) => m.conversationId === id)
    .sort((a, b) => a.createdAt - b.createdAt);
  return (
    <>
      <To screen="coach" />
      {!rows.conversations.length ? (
        <Empty />
      ) : (
        rows.conversations.map((c) => (
          <Button key={c._id} aria-pressed={id === c._id} onClick={() => set(c._id)}>
            <bdi>{c.title || "Conversation"}</bdi>
          </Button>
        ))
      )}
      {id && !messages.length && <Empty />}
      {messages.map((m) => (
        <section key={m._id}>
          <small>
            {m.role === "user"
              ? "You"
              : m.role === "assistant"
                ? "Coach"
                : "System"}
          </small>
          <p dir="auto">{m.content}</p>
        </section>
      ))}
    </>
  );
}
