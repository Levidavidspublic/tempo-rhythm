import { useState } from "react";
import type { Earlier } from "../../../lib/parts/rooms/earlier";
import { form, type Send } from "./Settings";
export function EarlierWork({ room, send }: { room: string; send: Send }) {
  const [rows, show] = useState<Earlier[]>();
  const [note, say] = useState("");
  const [picked, review] = useState<Earlier[]>();
  async function load() {
    say("Looking for older work…");
    try {
      const res = await fetch("/api/rooms/life", {
        method: "POST",
        headers: { "x-tempo-session": "1", "content-type": "application/json" },
        body: JSON.stringify({ op: "earlier" }),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      show(data.rows);
      say(data.rows.length ? "" : "No earlier jobs or chats.");
    } catch {
      say("Couldn't open earlier work. Try again.");
    }
  }
  return (
    <details>
      <summary>Move old work here</summary>
      <p>Bring job goals and chat titles here. The originals stay where they are.</p>
      {!rows && (
        <button type="button" onClick={load}>
          Show earlier work
        </button>
      )}
      <output>{note}</output>
      {picked ? (
        <>
          <h3>Bring these into this room?</h3>
          {picked.map((e) => (
            <p key={e.id}>{e.text}</p>
          ))}
          <button
            type="button"
            onClick={async () => {
              if (await send({ op: "import", room, items: picked })) {
                show(undefined);
                review(undefined);
                say("Added to the room.");
              }
            }}
          >
            Confirm
          </button>
          <button type="button" onClick={() => review(undefined)}>
            Back
          </button>
        </>
      ) : rows?.length ? (
        <form
          onSubmit={(e) => {
            const ids = form(e).getAll("pick");
            if (ids.length) review(rows.filter((x) => ids.includes(x.id)));
            else say("Pick a job or chat first.");
          }}
        >
          {rows.map((x) => (
            <label key={x.id}>
              <input type="checkbox" name="pick" value={x.id} />
              {x.kind} · {x.text}
            </label>
          ))}
          <button type="submit">Review</button>
        </form>
      ) : null}
    </details>
  );
}
