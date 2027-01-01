import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useRoomDraft, useTalkText } from "./Draft";
import { useState } from "react";
import { type Card, result } from "../../../lib/parts/rooms/door";
import { type Room, type State, find } from "../../../lib/parts/rooms/state";
import { type Send, form } from "./Settings";

export function Offer({
  r,
  rooms,
  send,
  chosen,
  close,
}: {
  r: Room;
  rooms: Room[];
  send: Send;
  chosen: string;
  close: () => void;
}) {
  const talk = useTalkText(r.id);
  const draft = useRoomDraft("offer:" + r.id + ":" + chosen, send, talk);
  const options = rooms.filter(
    (b) => b !== r && !b.sealed && !b.archived && b.accept && !b.stopped
  );
  const [dest, pick] = useState(options[0]?.id);
  const b = options.find((x) => x.id === dest);
  return (
    <section>
      <h2>Send this to…</h2>
      {b ? (
        <form
          onSubmit={async (e) => {
            const f = form(e);
            if (
              await draft.save({
                op: "offer",
                room: r.id,
                to: b.id,
                ...Object.fromEntries(f),
                items: f.getAll("items"),
              })
            )
              close();
          }}
        >
          <label>
            From
            <select name="asker">
              {r.places.map((a) => (
                <option key={a.handle}>{a.handle}</option>
              ))}
            </select>
          </label>
          <label>
            Room
            <select value={dest} onChange={(e) => pick(e.target.value)}>
              {options.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Agent
            <select name="agent">
              {b.places.map((a) => (
                <option key={a.handle}>{a.handle}</option>
              ))}
            </select>
          </label>
          {draft.help("goal")}
          <label>
            What should they do?
            <WritingArea {...draft.field("goal", talk)} maxLength={240} required />
          </label>
          {draft.help("why")}
          <label>
            Why?
            <WritingInput {...draft.field("why")} required />
          </label>
          {draft.help("back")}
          <label>
            What do you want back?
            <WritingInput {...draft.field("back")} required />
          </label>
          {r.entries.map((e) => (
            <label key={e.id}>
              <input type="checkbox" name="items" value={e.id} defaultChecked={chosen === e.id} />
              <bdi>{e.text}</bdi>
            </label>
          ))}
          <button type="submit" className="lit">
            Check the card
          </button>
        </form>
      ) : (
        <p>Start another room that accepts hand-overs first.</p>
      )}
      <button type="button" onClick={close}>
        Cancel
      </button>
    </section>
  );
}
export function Decision({ s, c, send }: { s: State; c: Card; send: Send }) {
  const r = find(s, c.from),
    b = find(s, c.to);
  const draft = useRoomDraft("decision:" + c.id + ":" + c.version, send);
  const act = (op: string, fields = {}) => send({ op, room: r.id, id: c.id, ...fields });
  const [problem, warn] = useState("");
  const [edit, change] = useState(false);
  const [items, tick] = useState(c.items.map((e) => e.id));
  const sentence = r.title + " asks " + b.title + " for help";
  const price = c.account + " · " + c.model + " · At most $0.00 (example)";
  return (
    <section id={"roomDecision-" + c.id} className="decision" aria-label="Hand-over">
      <h3>{sentence}</h3>
      <p>
        <bdi dir="ltr">
          @{c.asker} ({r.title}) → @{c.agent} ({b.title})
        </bdi>{" "}
        · {c.status}
      </p>
      {c.status === "Done" ? (
        <>
          <p>{result(c)}</p>
          <p>Keep this answer? No action will run.</p>
          <button type="button" className="lit" onClick={() => act("accept")}>
            Keep answer
          </button>
        </>
      ) : c.status === "Has a question" ? (
        <form
          onSubmit={(e) =>
            draft.save({ op: "answer", room: r.id, id: c.id, text: form(e).get("text") })
          }
        >
          {draft.help("text")}
          <label>
            {c.question}
            <WritingInput {...draft.field("text")} required />
          </label>
          <button type="submit">Send answer</button>
        </form>
      ) : edit ? (
        <form
          onSubmit={async (e) => {
            if (await draft.save({ op: "revise", room: r.id, id: c.id, goal: form(e).get("goal") }))
              change(false);
          }}
        >
          <label>
            What should they do?
            <WritingInput {...draft.field("goal", c.goal)} required />
          </label>
          {draft.help("goal")}
          <button type="submit">Review again</button>
          <button type="button" onClick={() => change(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          <p dir="auto">
            <b>@{c.asker}</b> · {c.goal}
          </p>
          <p>
            Why · <bdi>{c.why}</bdi>
            <br />
            Return · <bdi>{c.back}</bdi>
          </p>
          <strong>
            Goes across · the request above
            {items.length === 1 && c.items.find((e) => e.id === items[0])?.kind === "Files"
              ? " and one file"
              : items.length
                ? " and " + items.length + " checked item" + (items.length > 1 ? "s" : "")
                : ""}
            . Nothing else.
          </strong>
          {c.items.map((e) => (
            <label key={e.id}>
              <input
                type="checkbox"
                checked={items.includes(e.id)}
                onChange={(event) =>
                  tick(event.target.checked ? [...items, e.id] : items.filter((x) => x !== e.id))
                }
              />
              <bdi>{e.text}</bdi>
            </label>
          ))}
          <p>May suggest a task only.</p>
          <p>{price}</p>
          <p>Nothing goes over without your yes. Expires in three days.</p>
          <button type="button" className="lit" onClick={() => act("yes", { items })}>
            Allow
          </button>
          <button type="button" onClick={() => change(true)}>
            Change it
          </button>
          <button type="button" onClick={() => act("no")}>
            Not now
          </button>
          {problem && <output>{problem}</output>}
          {r.aloud && (
            <button
              type="button"
              onClick={() => {
                if (!("speechSynthesis" in window)) {
                  warn("Read aloud is unavailable on this device.");
                  return;
                }
                const speech = new SpeechSynthesisUtterance(
                  [
                    sentence,
                    c.goal,
                    c.why,
                    c.back,
                    ...c.items.filter((e) => items.includes(e.id)).map((e) => e.text),
                    price,
                    "Allow. Change it. Not now.",
                  ].join(". ")
                );
                const local = speechSynthesis
                  .getVoices()
                  .find((v) => v.localService && (r.voice === "Usual" || v.name === r.voice));
                if (!local) {
                  warn("Choose a voice installed on this device.");
                  return;
                }
                warn("");
                speech.voice = local;
                speech.rate = r.speed;
                speechSynthesis.speak(speech);
              }}
            >
              Read aloud
            </button>
          )}
        </>
      )}
    </section>
  );
}
