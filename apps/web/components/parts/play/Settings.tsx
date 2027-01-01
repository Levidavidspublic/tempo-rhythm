import { useState } from "react";
import { Button } from "../../flow/ui";
import { Switch } from "../../ui/switch";
import { ids, kinds, names, roads, type Book, type Settings } from "../../../lib/parts/play/book";
import { active } from "../../../lib/parts/play/trail";

export type Save = (next: Book, after?: () => void) => void;
const options = {
  stamps: "Show stamps",
  numbers: "Show numbers",
  party: "A small celebration",
  sound: "Soft sound when device sounds are on",
  remind: "A weekly note here",
  today: "Also show on Today",
};

export function Choices({
  b,
  save,
  reset,
  day,
}: {
  b: Book;
  save: Save;
  reset: () => void;
  day: string;
}) {
  const s = b.settings;
  const [confirm, ask] = useState(false);
  const change = (patch: Partial<Settings>) => save({ ...b, settings: { ...s, ...patch } });
  return (
    <details>
      <summary>Play settings</summary>
      <label>
        Journey
        <select
          name={ids.road}
          value={s.road}
          onChange={(e) => change({ road: e.target.value as Settings["road"] })}
        >
          {roads.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>What counts</legend>
        {kinds.map((k) => (
          <label key={k} htmlFor={"play-" + k}>
            {names[k]}
            <Switch
              id={"play-" + k}
              name={ids.count}
              aria-label={names[k]}
              checked={s.count.includes(k)}
              onCheckedChange={(v) =>
                change({ count: v ? [...s.count, k] : s.count.filter((x) => x !== k) })
              }
            />
          </label>
        ))}
      </fieldset>
      <label>
        Enough for today
        <select
          name={ids.stop}
          value={s.stop}
          onChange={(e) => change({ stop: Number(e.target.value) as Settings["stop"] })}
        >
          {[3, 5, 8].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
        <label key={k} htmlFor={"play-" + k}>
          {options[k]}
          <Switch
            id={"play-" + k}
            name={ids[k]}
            aria-label={options[k]}
            checked={s[k]}
            onCheckedChange={(v) => change({ [k]: v })}
          />
        </label>
      ))}
      {s.count.includes("rest") && (
        <label>
          Plan a rest day
          <input
            type="date"
            min={day}
            value={b.rest ?? ""}
            onChange={(e) => {
              const rest = e.target.value;
              if (rest >= day || !rest) save({ ...b, rest: rest || undefined });
            }}
          />
        </label>
      )}
      <div className="play-row">
        <Button onClick={() => save({ ...b, start: active(b).length })}>Start a new journey</Button>
        <Button onClick={() => ask(true)}>Delete all game things</Button>
      </div>
      {confirm && (
        <fieldset aria-label="Confirm deletion">
          <p>This clears your stamps, words, pictures and choices. Your tasks and habits stay.</p>
          <Button onClick={() => ask(false)}>Keep them</Button>
          <Button name={ids.reset} onClick={reset}>
            Yes, delete my game
          </Button>
        </fieldset>
      )}
    </details>
  );
}
