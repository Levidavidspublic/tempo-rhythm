import { useContext } from "react";
import type { Stop } from "@/lib/ai/stops";
import { Button, Context } from "./ui";

export type Place = Omit<Stop, "text">;
const names = { accounts: "Open Accounts", aiKeys: "Open Who answers?", controls: "Open this setting" };

/** Where the workspace opens a place. Settings keeps its parts on one screen and opens the named one. */
export const openPlace = ({ place, setting }: Place): ["settings" | "aiKeys", string?] =>
  place === "aiKeys" ? ["aiKeys"] : ["settings", place === "accounts" ? "accounts" : "controls" + (setting ? ":" + setting : "")];

/** Leads from a refusal to the setting that it names. */
export function StopLink({ stop }: { stop?: Place }) {
  const flow = useContext(Context);
  if (!stop) return null;
  // The older pages have no workspace around them.
  if (!flow) return <a href={stop.place === "aiKeys" ? "/settings/ai-keys" : "/settings"}>{names[stop.place]}</a>;
  return <Button onClick={() => flow.go(...openPlace(stop))}>{names[stop.place]}</Button>;
}
