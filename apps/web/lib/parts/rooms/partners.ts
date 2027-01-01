import { check, safety, RoomNotice, type Identity, type Book } from "./policy";
import { type State, find, place, ready } from "./state";

// A partner gets no command channel. A link adapter must bind the place before
// calling this function. Only an offer can cross the room boundary.
export type PartnerStop = {
  accounts: () => Promise<boolean>;
  crew: () => Promise<boolean>;
};
export const exampleStop: PartnerStop = {
  async accounts() {
    return true;
  },
  async crew() {
    return false;
  },
};
export async function stopPartners(ports: PartnerStop) {
  const results = await Promise.allSettled([ports.accounts(), ports.crew()]);
  return results.map((result, i) => ({
    name: i === 0 ? "Accounts" : "Outside programs",
    confirmed: result.status === "fulfilled" && result.value,
  }));
}
export type Note = { to: string; kind: "Work" | "Report"; text: string };
export function routeNote(
  s: State,
  person: string,
  who: Identity,
  note: Note,
  step: number,
  book: Book,
  now: number
) {
  check(person === who.person);
  const fixed = safety([note.text]);
  if (fixed) throw new RoomNotice(fixed);
  const r = find(s, who.room);
  check(
    !r.sealed && Number.isInteger(step) && step >= 0 && step < r.steps,
    "Ask before another step."
  );
  const source = place(r, who.handle);
  const target = place(r, note.to);
  check(source !== target && note.text.includes("@" + target.handle));
  const rule =
    r.rules[source.handle + "/" + target.handle] ?? (source === r.places[0] ? "Work" : "Report");
  check(rule === "Work" || (rule === "Report" && note.kind === "Report"));
  const space = { ...r, hours: r.hours ?? s.hours };
  ready(space, source.handle, book, now);
  const cost = ready(space, target.handle, book, now);
  return { text: note.text, by: source.handle, step: step + 1, cost };
}
