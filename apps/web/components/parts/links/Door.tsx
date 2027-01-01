"use client";

import { Children, lazy, type ReactNode, type RefObject, Suspense } from "react";
import type { Kind } from "../../../lib/parts/links/text";
import { useFlow } from "../../flow/ui";

/** Link anything with @. Off, nothing is drawn or loaded and a saved "@Name" reads as these words. */
// A bare browser bundle has no process.
export const on = typeof process !== "undefined" && process.env.NEXT_PUBLIC_TEMPO_PART_LINKS === "1";
const Parts = on
  ? {
      Picker: lazy(() => import("./Links").then((part) => ({ default: part.Picker }))),
      Words: lazy(() => import("./Links").then((part) => ({ default: part.Words }))),
      Row: lazy(() => import("./Links").then((part) => ({ default: part.Row }))),
      Places: lazy(() => import("./Links").then((part) => ({ default: part.Places }))),
    }
  : null;

function Live({ children }: { children: ReactNode }) {
  const { mock } = useFlow();
  return mock ? null : <Suspense fallback={null}>{children}</Suspense>;
}

/** The matches for what is typed after an @ in `box`, a text field or the element around the page editor. */
export function AtPicker({ box }: { box: RefObject<HTMLElement | null> }) {
  return Parts && <Live><Parts.Picker box={box} /></Live>;
}
/** The text, with its links. */
export function AtWords({ text }: { text: string }) {
  return Parts && text.includes("@") ? <Suspense fallback={text}><Parts.Words text={text} /></Suspense> : text;
}
/** What Markdown draws from a page: the strings in it get their links, everything else stays. */
export function atText(children: ReactNode): ReactNode {
  return Parts ? Children.map(children, (child) => (typeof child === "string" && child.includes("@") ? <AtWords text={child} /> : child)) : children;
}
type Tag = { children?: ReactNode };
export const atTags = on
  ? {
      p: ({ children }: Tag) => <p>{atText(children)}</p>,
      li: ({ children }: Tag) => <li>{atText(children)}</li>,
      h2: ({ children }: Tag) => <h2>{atText(children)}</h2>,
      h3: ({ children }: Tag) => <h3>{atText(children)}</h3>,
      td: ({ children }: Tag) => <td>{atText(children)}</td>,
      strong: ({ children }: Tag) => <strong>{atText(children)}</strong>,
      em: ({ children }: Tag) => <em>{atText(children)}</em>,
    }
  : {};
/** The links of a field that can only show plain words. */
export function AtRow({ text }: { text: string }) {
  return Parts && text.includes("@") ? <Live><Parts.Row text={text} /></Live> : null;
}
/** "Mentioned in 3 places", folded. `instead` is shown when the part is off. */
export function Mentioned({ kind, id, instead }: { kind: Kind; id: string; instead?: ReactNode }) {
  const { mock } = useFlow();
  if (!Parts || mock) return <>{instead}</>;
  return <Live><Parts.Places key={kind + id} kind={kind} id={id} /></Live>;
}
