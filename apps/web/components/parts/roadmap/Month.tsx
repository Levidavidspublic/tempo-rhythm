import { useState } from "react";
import { shift, week } from "@/lib/insforge/flow/dates";
import { Button } from "../../flow/ui";

// Use the shared calendar's civil dates. A station stays put across time zones.
export function Month({ days }: { days: string[] }) {
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  const [picked, pick] = useState("");
  const month = months.includes(picked) ? picked : months[0];
  if (!month) return <p>No dates yet. Edit a station to add one if you like.</p>;
  const first = month + "-01";
  const start = week(first);
  const label = new Date(first + "T00:00:00Z").toLocaleDateString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const dates = Array.from({ length: 42 }, (_, i) => shift(start, i)).filter(
    (day) => day.slice(0, 7) <= month
  );
  const index = months.indexOf(month);
  return (
    <section aria-label="Station calendar">
      <div className="actions">
        {index > 0 && <Button onClick={() => pick(months[index - 1])}>Earlier dates</Button>}
        <h3 aria-live="polite">{label}</h3>
        {index < months.length - 1 && (
          <Button onClick={() => pick(months[index + 1])}>Later dates</Button>
        )}
      </div>
      <div className="dates" dir="ltr">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((name) => (
          <span key={name}>{name}</span>
        ))}
        {dates.map((day) =>
          days.includes(day) ? (
            <a key={day} href={"#station-" + day} aria-label={"Show steps on " + day}>
              {Number(day.slice(-2))}
            </a>
          ) : (
            <span key={day}>{day.startsWith(month) ? Number(day.slice(-2)) : ""}</span>
          )
        )}
      </div>
    </section>
  );
}
