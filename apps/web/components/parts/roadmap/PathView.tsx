import { Month } from "./Month";
import { useState } from "react";
import { agenda, move, type Path } from "@/lib/parts/roadmap/model";
import { Button } from "../../flow/ui";

export function PathView({
  value,
  edit,
  save,
  remove,
}: {
  value: Path;
  edit: (at: number) => void;
  save: (p: Path) => void;
  remove: () => void;
}) {
  const [view, setView] = useState("Path");
  const [confirm, ask] = useState(false);
  const { stations } = value;
  const next = stations.findIndex((s) => !s.done);
  const calendar = view === "Calendar";
  const rows = calendar ? agenda(stations) : stations.map((s, i) => ({ ...s, i }));
  return (
    <>
      <h2 dir="auto">{value.goal}</h2>
      <p>
        Starting point · <bdi>{value.start}</bdi>
      </p>
      <fieldset className="actions" aria-label="View">
        {["Path", "List", "Calendar"].map((name) => (
          <Button key={name} aria-pressed={name === view} onClick={() => setView(name)}>
            {name}
          </Button>
        ))}
      </fieldset>
      {calendar && <Month days={rows.map((row) => row.day).filter(Boolean)} />}
      {next === -1 && <output>You reached the end of this path.</output>}
      <ol className={view === "Path" ? "trail" : "schedule"}>
        {rows.map(({ title, step, day, done, i }, index) => {
          const date = day ? (
            <time dateTime={day}>
              {new Date(day + "T00:00:00Z").toLocaleDateString("en", {
                dateStyle: "full",
                timeZone: "UTC",
              })}
            </time>
          ) : (
            "No date"
          );
          return (
            <li key={i} aria-current={i === next ? "step" : undefined}>
              {calendar && rows[index - 1]?.day !== day && (
                <h3 id={"station-" + day} tabIndex={-1}>
                  {date}
                </h3>
              )}
              <h3>
                <span>{done ? "Done" : i === next ? "Next" : i + 1} · </span>
                <bdi>{title}</bdi>
              </h3>
              <p dir="auto">{step}</p>
              {!calendar && day && <p>{date}</p>}
              <div className="actions">
                <Button
                  className={i === next ? "primary" : ""}
                  onClick={() =>
                    save({
                      ...value,
                      stations: stations.map((s, n) => (n === i ? { ...s, done: !done } : s)),
                    })
                  }
                >
                  {done ? "Reopen" : "Mark done"}
                </Button>
                <Button onClick={() => edit(i)}>Edit station</Button>
                {!calendar && i > 0 && (
                  <Button onClick={() => save({ ...value, stations: move(stations, i, -1) })}>
                    Move up
                  </Button>
                )}
                {!calendar && i < stations.length - 1 && (
                  <Button onClick={() => save({ ...value, stations: move(stations, i, 1) })}>
                    Move down
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="actions">
        {stations.length < 20 && <Button onClick={() => edit(stations.length)}>Add station</Button>}
        {confirm ? (
          <>
            <Button onClick={remove}>Yes, remove this path</Button>
            <Button onClick={() => ask(false)}>Keep it</Button>
          </>
        ) : (
          <Button className="link" onClick={() => ask(true)}>
            Remove path
          </Button>
        )}
      </div>
    </>
  );
}
