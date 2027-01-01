import { RoomNotice, check, safety } from "./policy";
import type { Command } from "./state";
export type Earlier = { id: string; kind: "Tasks" | "Talk"; text: string };
export type EarlierPort = { list: () => Promise<Earlier[]> };
export const exampleEarlier: EarlierPort = {
  async list() {
    return [{ id: "garden", kind: "Tasks", text: "Water the seedlings" }];
  },
};
export async function selection(port: EarlierPort, cmd: Command) {
  const items = cmd.items;
  check(
    Array.isArray(items) && items.length > 0 && items.length <= 30,
    "Pick one to thirty items."
  );
  const available = await port.list();
  const picked = items.map((x) => {
    const current = available.find((e) => e.id === x?.id && e.text === x.text && e.kind === x.kind);
    check(current, "This changed. Look again.");
    return current;
  });
  const fixed = safety(picked.map((e) => e.text));
  if (fixed) throw new RoomNotice(fixed);
  return picked;
}
