import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useRoomDraft } from "./Draft";
import {
  type Book,
  type Hours,
  areas,
  label,
  levels,
  limits,
  risky,
} from "../../../lib/parts/rooms/policy";
import type { Command, Room } from "../../../lib/parts/rooms/state";
export type Send = (cmd: Command) => Promise<boolean>;
export function form(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return new FormData(e.currentTarget);
}
function time(f: FormData) {
  return {
    zone: f.get("zone"),
    start: f.get("start"),
    end: f.get("end"),
    days: f.getAll("dayOff").map(Number),
    rest: f.has("rest"),
  };
}
function Clock({ h, draft }: { h: Hours; draft: ReturnType<typeof useRoomDraft> }) {
  return (
    <>
      {draft.help("zone")}
      <label>
        Time zone
        <WritingInput {...draft.field("zone", h.zone)} required />
      </label>
      <label>
        Quiet from
        <input type="time" required name="start" defaultValue={h.start} />
      </label>
      <label>
        Until
        <input type="time" required name="end" defaultValue={h.end} />
      </label>
      <fieldset>
        <legend>Days off</legend>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
          <label key={day}>
            <input type="checkbox" name="dayOff" defaultChecked={h.days.includes(i)} value={i} />
            {day}
          </label>
        ))}
      </fieldset>
      <label>
        <input type="checkbox" name="rest" defaultChecked={h.rest} />
        Rest fully
      </label>
    </>
  );
}
export function MyHours({ h, send }: { h: Hours; send: Send }) {
  const draft = useRoomDraft("hours", send);
  return (
    <details>
      <summary>
        My quiet hours · {h.start} – {h.end}
      </summary>
      <form
        onSubmit={(e) => {
          const f = form(e);
          void draft.save({ op: "hours", hours: time(f) });
        }}
      >
        <Clock draft={draft} h={h} />
        <button type="submit">Save hours</button>
      </form>
    </details>
  );
}
type Props = { r: Room; send: Send; book: Book; simple: boolean; advanced: boolean };
export function Settings({ r, send, book, simple, advanced, h }: Props & { h: Hours }) {
  const draft = useRoomDraft("settings:" + r.id, send);
  const agent = useRoomDraft("agent:" + r.id, send);
  return (
    <>
      <details>
        <summary>
          Room settings · {r.tone}, {r.short ? "short" : "full"}
        </summary>
        <form
          onSubmit={(e) => {
            const f = form(e);
            void draft.save({
              op: "edit",
              room: r.id,
              ...Object.fromEntries(f),
              accept: f.has("accept"),
              short: f.has("short"),
              aloud: f.has("aloud"),
              hours: f.has("own") ? time(f) : null,
            });
          }}
        >
          {draft.help("title")}
          <label>
            Name
            <WritingInput {...draft.field("title", r.title)} required maxLength={120} />
          </label>
          {draft.help("purpose")}
          <label>
            Purpose
            <WritingInput {...draft.field("purpose", r.purpose)} required />
          </label>
          {draft.help("brief")}
          <label>
            Brief
            <WritingArea {...draft.field("brief", r.brief)} />
          </label>
          {draft.help("icon")}
          <label>
            Icon
            <WritingInput {...draft.field("icon", r.icon)} required maxLength={6} />
          </label>
          <label>
            Colour
            <select name="colour" defaultValue={r.colour}>
              {["Indigo", "Pine", "Clay"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Tone
            <select name="tone" defaultValue={r.tone}>
              {["Plain", "Gentle", "Direct"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            <input name="short" type="checkbox" defaultChecked={r.short} />
            Short answers
          </label>
          {draft.help("voice")}
          <label>
            Voice
            <WritingInput {...draft.field("voice", r.voice)} required />
          </label>
          <label>
            Speed
            <WritingInput name="speed" type="number" step=".1" min=".5" max="2" defaultValue={r.speed} />
          </label>
          <label>
            <input name="aloud" type="checkbox" defaultChecked={r.aloud} />
            Read aloud
          </label>
          <label>
            <input name="own" type="checkbox" defaultChecked={!!r.hours} />
            Use this room's hours
          </label>
          <Clock draft={draft} h={r.hours ?? h} />
          <label>
            <input name="accept" type="checkbox" defaultChecked={r.accept} />
            Allow hand-over requests
          </label>
          <label hidden={!advanced}>
            Steps
            <WritingInput type="number" min="1" max="20" name="steps" defaultValue={r.steps} />
          </label>
          <label>
            If the account stops
            <select name="fallback" defaultValue={r.fallback}>
              <option>Ask me</option>
              <option>Wait</option>
            </select>
          </label>
          <button type="submit">Save room</button>
        </form>
      </details>
      <Rights {...{ r, book, send, simple, advanced }} />
      {!simple && (
        <details>
          <summary>Agents · {r.places.length}</summary>
          {r.places.map((a, i) => (
            <section key={a.handle}>
              <h3>
                {a.display_name} @{a.handle}
                {i === 0 ? " · Lead" : ""}
              </h3>
              <button
                type="button"
                onClick={() =>
                  send({ op: a.stopped ? "start" : "stop", room: r.id, handle: a.handle })
                }
              >
                {a.stopped ? "Start" : "Stop"} @{a.handle}
              </button>
              {i > 0 && (
                <button
                  type="button"
                  onClick={() => send({ op: "remove", room: r.id, handle: a.handle })}
                >
                  Remove @{a.handle}
                </button>
              )}
              {advanced && (
                <>
                  <Rights {...{ r, book, send, simple, advanced }} handle={a.handle} />
                  {r.places
                    .filter((b) => b !== a)
                    .map((b) => (
                      <label key={b.handle}>
                        @{a.handle} to @{b.handle}
                        <select
                          value={r.rules[a.handle + "/" + b.handle] ?? (i ? "Report" : "Work")}
                          onChange={(e) =>
                            send({
                              op: "rule",
                              room: r.id,
                              from: a.handle,
                              to: b.handle,
                              rule: e.target.value,
                            })
                          }
                        >
                          <option value="Work">May give work</option>
                          <option value="Report">May only report</option>
                          <option value="None">No contact</option>
                        </select>
                      </label>
                    ))}
                </>
              )}
            </section>
          ))}
          {r.places.length < 6 && (
            <form
              onSubmit={async (e) => {
                const el = e.currentTarget;
                const f = form(e);
                if (await agent.save({ op: "add", room: r.id, ...Object.fromEntries(f) }))
                  el.reset();
              }}
            >
              {agent.help("name")}
              <label>
                Agent name
                <WritingInput {...agent.field("name")} required />
              </label>
              {agent.help("handle")}
              <label>
                @name
                <WritingInput {...agent.field("handle")} required placeholder="reader" />
              </label>
              <button type="submit">Add agent</button>
            </form>
          )}
        </details>
      )}
    </>
  );
}
function Rights({ r, book, send, handle, advanced, simple }: Props & { handle?: string }) {
  const draft = useRoomDraft("policy:" + r.id + ":" + handle, send);
  const p = r.places.find((a) => a.handle === handle)?.policy ?? r.policy;
  return (
    <details>
      <summary>
        {handle ? "@" + handle : "Room"} · USD {(p.month / 100).toFixed(2)} a month · {p.model}
      </summary>
      {risky(p) && (
        <p role="alert">
          This can mix outside words, personal data and sending. Split the work between two agents.
        </p>
      )}
      <form
        onSubmit={(e) => {
          const f = form(e);
          const next = { ...p, account: f.get("account"), model: f.get("model") };
          for (const k of levels) next[k] = areas.filter((a) => f.getAll(k).includes(a));
          for (const k of limits) next[k] = Math.round(Number(f.get(k)) * 100);
          void draft.save({ op: "policy", room: r.id, handle, policy: next });
        }}
      >
        <label hidden={simple}>
          Account
          <select name="account" defaultValue={p.account}>
            {!book.accounts.some((a) => a.id === p.account) && (
              <option value={p.account}>Account unavailable</option>
            )}
            {book.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {label(a)}
              </option>
            ))}
          </select>
        </label>
        {draft.help("model")}
        <label hidden={simple}>
          Model
          <WritingInput {...draft.field("model", p.model)} list="room-models" required />
        </label>
        {limits.map((k) => (
          <label hidden={simple && k !== "month"} key={k}>
            Limit per {k} in dollars
            <WritingInput
              type="number"
              min="0"
              max="1000"
              step=".01"
              required
              name={k}
              defaultValue={p[k] / 100}
            />
          </label>
        ))}
        {levels.map((k) => (
          <fieldset key={k} hidden={simple || (!advanced && k === "change")}>
            <legend>
              May {k}
              {k === "change" ? " after your yes" : ""}
            </legend>
            {areas.map((a) => (
              <label key={a}>
                <input
                  type="checkbox"
                  name={k}
                  value={a}
                  defaultChecked={p[k].includes(a)}
                  disabled={!!handle && !r.policy[k].includes(a)}
                />
                {a}
              </label>
            ))}
          </fieldset>
        ))}
        <p>Saving stops any active job in this room.</p>
        <button type="submit">Save limits and rights</button>
      </form>
    </details>
  );
}
