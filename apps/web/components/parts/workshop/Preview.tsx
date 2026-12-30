"use client";
import { useEffect, useState } from "react";
import type { Preview } from "../../../lib/parts/workshop/model";
import "./workshop.css";

export function Paper({ view }: { view: Preview }) {
  const table = view.format === "Table" || view.format === "Comparison";
  return (
    <article className="wkPaper" data-kind={view.format}>
      <h2 dir="auto">{view.title}</h2>
      {table ? (
        <table>
          <tbody>
            {view.lines.map((s, i) => (
              <tr key={String(i) + s}>
                {s.split("|").map((cell, j) =>
                  j ? (
                    <td key={String(j) + cell} dir="auto">
                      {cell}
                    </td>
                  ) : (
                    <th key={cell} dir="auto" scope="row">
                      {cell}
                    </th>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        view.lines.map((s, i) =>
          view.headings.includes(i) ? (
            <h3 key={String(i) + s} dir="auto">
              {s}
            </h3>
          ) : (
            <p key={String(i) + s} dir="auto">
              {s}
            </p>
          )
        )
      )}
    </article>
  );
}
export default function ReadOnly() {
  const [view, set] = useState<Preview | null>();
  useEffect(() => {
    const token = location.hash.slice(1);
    if (!/^[a-f0-9]{64}$/.test(token)) {
      set(null);
      return;
    }
    fetch("/api/flow/workshop", {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: { "x-workshop-view": token },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(set, () => set(null));
  }, []);
  return (
    <main className="wk">
      {view ? (
        <Paper view={view} />
      ) : (
        <output>{view === null ? "This link is no longer available." : "Opening…"}</output>
      )}
    </main>
  );
}
