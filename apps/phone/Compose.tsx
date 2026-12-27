import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { Action, Words, usePaper } from "./controls";
import type { createSession } from "./session";

type Session = ReturnType<typeof createSession>;

export function Compose({ session }: { session: Session }) {
  const [mode, choose] = useState<"capture" | "coach">("capture");
  const { busy, answer, question, cards, later } = session.state();
  const c = usePaper();
  const capture = mode === "capture";
  const label = capture ? "Empty your head" : "Ask Coach";
  const value = session.state()[mode];
  const body = { fontFamily: Platform.OS === "web" ? '"Source Sans 3", sans-serif' : undefined,
    fontSize: 17, lineHeight: 25, color: c.ink };
  const hint = { ...body, color: c.inkMuted, fontSize: 16 };
  const actions = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 } as const;
  return <View style={{ gap: 16, flexGrow: 1, flexShrink: 1, minWidth: 0, backgroundColor: c.paper,
    padding: 22, borderRadius: 16 }}>
    <View style={{ ...actions, justifyContent: "space-between" }}>
      <Text accessibilityRole="header" style={{ fontFamily: Platform.OS === "web" ? "Newsreader, serif" : "serif",
        fontSize: 28, color: c.ink }}>{label}</Text>
      <Action label={capture ? "Coach" : "Capture"} disabled={busy} press={() => choose(capture ? "coach" : "capture")} />
    </View>
    <Text style={hint}>{capture ? "Write it as it comes. Review one idea at a time." : "Ask about your day or pick a place to start."}</Text>
    <Words label={label} value={value} change={words => session.write(mode, words)} />
    <View style={{ ...actions, justifyContent: "space-between" }}>
      {capture ? <Text style={hint}>You choose what to save.</Text> :
        <Action label="What’s on my list?" disabled={busy || !!value} press={() => session.write(mode, "What is on my list?")} />}
      <Action label={capture ? "Review" : "Send"} primary disabled={busy || !value.trim()} press={() => session.send(mode)} />
    </View>
    {!!answer && <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
      {!!question && <Text style={hint}>{question}</Text>}
      <Text style={body}>{answer}</Text>
    </View>}
    {cards.map(card => {
      const editable = typeof card.payload.title === "string";
      const pending = card.status === "pending";
      return <View key={card.id} style={{ gap: 8, borderTopWidth: 1, borderColor: c.line, paddingTop: 16 }}>
        <Text style={{ ...hint, color: c.accent }}>{card.kind === "page" ? "Note" :
          card.kind[0].toUpperCase() + card.kind.slice(1)} · {pending ? "For review" :
            card.status === "accepted" ? "Saved" : card.status === "rejected" ? "Rejected" : "Undone"}</Text>
        {card.edit === undefined ? <Text style={{ ...body, fontWeight: "600" }}>{card.title}</Text> :
          <Words label="Card title" value={card.edit} change={words => session.edit(card.id, words)} />}
        {pending && Object.entries(card.payload).map(([key, item]) => {
          if (key === "title" || item == null || typeof item === "object") return null;
          const name = key.replace(/([A-Z])/g, " $1").toLowerCase();
          const date = typeof item === "string" && /^\d{4}-\d\d-\d\d$/.test(item);
          const time = typeof item === "number" && (key.endsWith("Ms") || key === "dueAt");
          return <Text key={key} style={hint}>{name} · {date ? new Date(item + "T12:00").toLocaleDateString("en", {
            weekday: "short", month: "short", day: "numeric" }) : time ? new Date(item).toLocaleString("en") : String(item)}</Text>;
        })}
        {!!card.why && pending && <Text style={hint}>{card.why}</Text>}
        {pending ? <View style={actions}>
          <Action label="Accept" primary disabled={busy || (card.edit !== undefined && !card.edit.trim())}
            press={() => session.decide(card.id, "accept")} />
          {editable && card.edit === undefined && <Action label="Edit" disabled={busy} press={() => session.edit(card.id, card.title)} />}
          <Action label="Reject" disabled={busy} press={() => session.decide(card.id, "reject")} />
        </View> : card.status === "accepted" &&
          <Action label="Undo" disabled={busy} press={() => session.decide(card.id, "undo")} />}
      </View>;
    })}
    {!!later.length && <Text style={hint}>Still in your draft{"\n"}{later.join("\n")}</Text>}
  </View>;
}
