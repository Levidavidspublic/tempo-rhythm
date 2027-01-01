"use client";

import { type RefObject, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { EditorView } from "@milkdown/kit/prose/view";
import { find, load, mentions, namesOf, pick, watch } from "../../../lib/parts/links/client";
import { type AtRoot, type Kind, kindWords, type Match, type Place, splitAt, typedAt } from "../../../lib/parts/links/text";
import { useFlow } from "../../flow/ui";
import "./links.css";

const noNames = () => [];
type Editable = HTMLElement & { tempoWritingView?: EditorView };

export function useNames() {
  const { uid, mock } = useFlow();
  const names = useSyncExternalStore(watch, () => namesOf(uid), noNames);
  useEffect(() => { if (!mock) void load(uid); }, [uid, mock]);
  return names;
}

/** Opens what a link points to. The list of tasks hears it itself when it is open already. */
export function useOpen() {
  const { go, screen } = useFlow();
  return useCallback((kind: Kind | Place["kind"], id: string) => {
    if (kind === "task" && screen === "tasks") return void window.dispatchEvent(new CustomEvent("tempo:open-task", { detail: id }));
    if (kind === "task") go("tasks", id);
    else if (kind === "page") go("page", id);
    else if (kind === "goal") go("goal", id);
    else if (kind === "habit") go("habit", id);
    else if (kind === "run") go("jobs", id);
    else if (kind === "crew") go("agentMap");
    else go("history", id);
  }, [go, screen]);
}

function useParts(text: string) {
  const names = useNames();
  return useMemo(() => {
    const known = new Map(names.map((one) => [one.name, one]));
    return splitAt(text, [...known.keys()]).map((part) => ({ text: part.text, to: part.name ? known.get(part.name) : undefined }));
  }, [text, names]);
}

export function Words({ text }: { text: string }) {
  const open = useOpen();
  return <>{useParts(text).map(({ text: words, to }, n) => to?.kind && to.id
    ? <button key={n} type="button" className="at-link" title={kindWords[to.kind]} onClick={() => open(to.kind!, to.id!)}>{words.slice(1)}</button>
    : words)}</>;
}

export function Row({ text }: { text: string }) {
  const open = useOpen();
  const found = new Map(useParts(text).flatMap(({ to }) => (to?.kind && to.id ? [[to.name, to] as const] : [])));
  if (!found.size) return null;
  return (
    <div className="at-row">
      <small>Links</small>
      {[...found.values()].map(({ name, kind, id }) => (
        <button key={name} type="button" className="at-link" title={kindWords[kind!]} onClick={() => open(kind!, id!)}>{name}</button>
      ))}
    </div>
  );
}

export function Places({ kind, id }: { kind: Kind; id: string }) {
  const open = useOpen();
  const { rows } = useFlow();
  const names = useNames();
  // A page can also be linked in the older way, without a name of its own.
  const asked = kind === "page" || names.some((one) => one.kind === kind && one.id === id);
  const [places, set] = useState<Place[]>([]);
  useEffect(() => {
    if (!asked) return;
    let live = true;
    mentions(kind, id).then((list) => { if (live) set(list); }, () => {});
    return () => { live = false; };
    // Saved pages and tasks can bring a new place or take one away.
  }, [asked, kind, id, names, rows.notes, rows.tasks]);
  if (!places.length) return null;
  return (
    <details className="at-places">
      <summary>Mentioned in {places.length} {places.length === 1 ? "place" : "places"}</summary>
      <ul>
        {places.map((place) => (
          <li key={place.kind + place.id}>
            <small>{place.kind === "talk" ? "Coach" : kindWords[place.kind]}</small>
            <button type="button" className="at-link" onClick={() => open(place.kind, place.id)}>
              <bdi>{place.title || "Untitled"}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

type Spot = { query: string; start: number; end: number; top?: number; put: (text: string) => void };

/** The @ word at the caret of a text field or of the page editor. */
function spotIn(box: HTMLElement | null): Spot | null {
  const field = document.activeElement;
  if (!box || !field || !box.contains(field)) return null;
  if (field instanceof HTMLTextAreaElement) {
    const end = field.selectionStart;
    if (field.readOnly || end !== field.selectionEnd) return null;
    const typed = typedAt(field.value.slice(0, end));
    return typed && {
      ...typed, end,
      put(text) {
        field.focus();
        field.setSelectionRange(typed.start, end);
        // Typed like by hand, so the screen hears it and Undo takes it back.
        if (!document.execCommand("insertText", false, text)) {
          field.setRangeText(text, typed.start, end, "end");
          field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        }
      },
    };
  }
  const view = (field as Editable).tempoWritingView;
  if (!view?.editable || !view.state.selection.empty) return null;
  const { $from, from } = view.state.selection;
  if ($from.parent.type.spec.code) return null;
  const typed = typedAt($from.parent.textBetween(0, $from.parentOffset, "\n", "\n"));
  if (!typed) return null;
  const start = from - typed.query.length - 1;
  return {
    query: typed.query, start, end: from,
    top: view.coordsAtPos(from).bottom - box.getBoundingClientRect().top + 6,
    put(text) {
      view.dispatch(view.state.tr.insertText(text, start, from).scrollIntoView());
      view.focus();
    },
  };
}

export function Picker({ box }: { box: RefObject<HTMLElement | null> }) {
  const { uid } = useFlow();
  const names = useNames();
  const open = useOpen();
  const [shown, show] = useState<{ spot: Spot; matches: Match[] } | null>(null);
  const [active, move] = useState(0);
  // Escape leaves the words as they are until another @ is typed.
  const left = useRef(-1);
  const turn = useRef(0);
  const live = useRef({ shown, active });
  useEffect(() => { live.current = { shown, active }; });

  const choose = useCallback((match: Match) => {
    const spot = spotIn(box.current);
    show(null);
    turn.current++;
    if (!spot) return;
    spot.put("@" + match.name + " ");
    void pick(uid, match);
  }, [box, uid]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = () => { turn.current++; clearTimeout(timer); show(null); };
    const look = () => {
      const spot = spotIn(box.current);
      if (!spot) { left.current = -1; return close(); }
      if (spot.start === left.current) return close();
      clearTimeout(timer);
      const mine = ++turn.current;
      timer = setTimeout(() => {
        find(spot.query).then((matches) => {
          if (mine !== turn.current) return;
          // The help numbers come before any list.
          if (!matches.length || document.querySelector("[data-writing-contacts]")) return show(null);
          move(0);
          show({ spot, matches });
        }, () => { if (mine === turn.current) show(null); });
      }, 180);
    };
    const input = (event: Event) => {
      if (event.target instanceof Node && box.current?.contains(event.target)) setTimeout(look);
    };
    const keys = (event: KeyboardEvent) => {
      const { shown: now, active: at } = live.current;
      if (!now || event.isComposing || !(event.target instanceof Node) || !box.current?.contains(event.target)) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp")
        move((at + (event.key === "ArrowDown" ? 1 : now.matches.length - 1)) % now.matches.length);
      else if (event.key === "Enter" && !event.shiftKey) choose(now.matches[at]);
      else if (event.key === "Escape") { left.current = now.spot.start; close(); }
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const away = (event: FocusEvent) => {
      if (event.target instanceof Node && box.current?.contains(event.target)) close();
    };
    // On window, so Escape closes this list and not the sheet around it, and Enter picks instead of sending.
    window.addEventListener("keydown", keys, true);
    document.addEventListener("input", input, true);
    document.addEventListener("focusout", away, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", keys, true);
      document.removeEventListener("input", input, true);
      document.removeEventListener("focusout", away, true);
    };
  }, [box, choose]);

  // In the page editor a saved name is drawn as a link (page-editor.ts reads this), and a tap opens it.
  useEffect(() => {
    const root = box.current as AtRoot | null;
    if (!root || root instanceof HTMLTextAreaElement) return;
    root.tempoNames = { all: names.map(({ name }) => name), live: new Set(names.flatMap((one) => (one.id ? [one.name] : []))) };
    const view = root.querySelector<Editable>(".ProseMirror")?.tempoWritingView;
    view?.dispatch(view.state.tr);
  }, [box, names]);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-at]") : null;
      if (!link || !box.current?.contains(link)) return;
      const to = names.find(({ name }) => name === link.dataset.at);
      if (to?.kind && to.id) open(to.kind, to.id);
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [box, names, open]);

  if (!shown) return null;
  return (
    <ul className="at-list" role="listbox" aria-label="Link to" data-floating={shown.spot.top === undefined ? undefined : ""}
      style={shown.spot.top === undefined ? undefined : { top: shown.spot.top }}>
      {shown.matches.map((match, n) => (
        <li key={match.kind + match.id} role="presentation">
          <button type="button" role="option" tabIndex={-1} aria-selected={n === active}
            onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(match)}>
            <span><bdi>{match.title}</bdi></span>
            <small>{kindWords[match.kind]}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}
