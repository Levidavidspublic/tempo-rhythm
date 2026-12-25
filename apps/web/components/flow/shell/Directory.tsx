import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { routes, type Screen } from "../routes";
import { Button, Field, useFlow } from "../ui";
import { places } from "./places";

export type Entry = Screen | "mailbox" | "updates";
export function entries(mock: boolean, admin: boolean) {
  return [...places(mock, admin), "updates", "mailbox"] as Entry[];
}
export function label(key: Entry) {
  if (key === "mailbox") return "Private mailbox";
  if (key === "updates") return "Updates";
  return routes[key].en;
}
export function Directory({ choose }: { choose: (key: Entry) => void }) {
  const { mock, account } = useFlow();
  const [query, search] = useState("");
  const list = entries(mock, !!account.access?.isAdmin).filter((key) =>
    label(key).toLowerCase().includes(query.trim().toLowerCase())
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
        {list.map((key) => (
          <Button key={key} onClick={() => choose(key)}>
            {label(key)} <ArrowUpRight size={16} aria-hidden="true" />
          </Button>
        ))}
      </div>
      {!list.length && <p>Try a different name.</p>}
    </>
  );
}
