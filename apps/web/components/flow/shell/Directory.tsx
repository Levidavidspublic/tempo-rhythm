import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { routes, screenName, type Screen } from "../routes";
import { Button, Field, useFlow } from "../ui";
import { places } from "./places";

export type Entry = Screen | "mailbox" | "updates";
export function entries(mock: boolean, admin: boolean) {
  return [...places(mock, admin), "updates", "mailbox"] as Entry[];
}
export function label(key: Entry) {
  if (key === "mailbox") return "Private mailbox";
  if (key === "updates") return "Updates";
  return screenName(key);
}
export function Directory({ choose }: { choose: (key: Entry) => void }) {
  const { mock, account } = useFlow();
  return <DestinationList choose={choose} list={entries(mock, !!account.access?.isAdmin)} />;
}
export type Counts = Partial<Record<Screen, number>>;
export function DestinationList({
  choose,
  list: all,
  counts,
  current,
}: {
  choose: (key: Entry) => void;
  list: Entry[];
  counts?: Counts;
  /** Where the person is now. */
  current?: Screen;
}) {
  const [query, search] = useState("");
  const list = all.filter((key) =>
    [label(key), key === "mailbox" || key === "updates" ? "" : routes[key].en]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  return (
    <>
      <Field
        type="search"
        label="Search"
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      <div className="tiles palette-list">
        {list.map((key) => {
          const count = key === "mailbox" || key === "updates" ? undefined : counts?.[key];
          return (
            <Button
              key={key}
              aria-label={label(key)}
              aria-current={key === current ? "page" : undefined}
              aria-description={count ? `${count} waiting` : undefined}
              onClick={() => choose(key)}
            >
              {label(key)}
              {!!count && <span className="menu-count">{count}</span>}{" "}
              <ArrowUpRight size={16} aria-hidden="true" />
            </Button>
          );
        })}
      </div>
      {!list.length && <p>Try a different name.</p>}
    </>
  );
}
