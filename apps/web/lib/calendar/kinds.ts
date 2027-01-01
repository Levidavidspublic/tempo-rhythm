// A soft colour for work, health, home and learning. Simple words decide, and the person's own choice comes first.
// Not sure means no colour. The choice is kept by the id of the event, never by its words.
import { splitPlace } from "./sentence";
import { kindLists } from "./words-for-kinds";

export const kinds = ["work", "health", "home", "learn"] as const;
export type Kind = (typeof kinds)[number];
export const kindWords: Record<Kind, string> = { work: "Work", health: "Health", home: "Home", learn: "Learning" };

export function kindOf(title: string, chosen?: string): Kind | undefined {
  if (chosen === "none") return;
  if (kinds.includes(chosen as Kind)) return chosen as Kind;
  // Only the name counts. A lesson in a house is a lesson.
  const words = splitPlace(title).name.toLowerCase().normalize("NFC");
  return (["health", "learn", "work", "home"] as const).find((kind) => kindLists[kind].test(words));
}
const place = (uid: string) => "tempo-calendar-kinds:" + uid;
export function readKinds(uid: string): Record<string, string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(place(uid)) ?? "{}");
    return kept && typeof kept === "object" && !Array.isArray(kept) ? (kept as Record<string, string>) : {};
  } catch {
    return {};
  }
}
export function keepKind(uid: string, id: string, kind: string) {
  const all = Object.entries({ ...readKinds(uid), [id]: kind }).slice(-400);
  const next = Object.fromEntries(all);
  try {
    localStorage.setItem(place(uid), JSON.stringify(next));
  } catch { /* Storage may be off. The choice then lasts as long as the page. */ }
  return next;
}
