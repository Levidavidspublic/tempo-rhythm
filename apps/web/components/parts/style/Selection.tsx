"use client";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useEffect, useCallback, useRef, useState } from "react";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import {
  ReadAloudButton,
  useSpeechSupported,
  useStopReadingOnLeave,
} from "@/components/chat/ReadAloudButton";
import { Button, Sheet, useFlow } from "@/components/flow/ui";
import {
  changes,
  missing,
  modes,
  rewrite,
  savedStyle,
  type Mode,
  type StyleEngine,
} from "@/lib/parts/style/tools";
import "./style.css";

export type Passage = {
  text: string;
  context: string;
  replace: (next: string) => boolean;
};

export function Compare({
  passage,
  style,
  done,
  sourceGate,
  engine = { rewrite },
}: {
  sourceGate: ReturnType<typeof useHelpGate>;
  engine?: Pick<StyleEngine, "rewrite">;
  passage: Passage;
  style: string;
  done: () => void;
}) {
  const [mode, set] = useState<Mode>();
  const [skip, omit] = useState<number[]>([]);
  const [error, fail] = useState(false);
  const gate = useHelpGate();
  const voice = useSpeechSupported();
  useStopReadingOnLeave();
  const { text, context } = passage;
  const [proposal, suggest] = useState(text);
  const [busy, wait] = useState(false);
  const [failed, reject] = useState(false);
  async function choose(m: Mode) {
    wait(true);
    reject(false);
    set(undefined);
    try {
      const result = await engine.rewrite(text, m, style);
      if (!result.trim()) throw Error();
      suggest(result);
      omit([]);
      set(m);
    } catch {
      reject(true);
    } finally {
      wait(false);
    }
  }
  const parts = changes(text, proposal);
  const next = !mode ? text : parts.map((p, i) => (skip.includes(i) ? p.old : p.next)).join("");
  // Keep the exact key that the person already closed while typing.
  // A new proposal gets an independent check.
  const source = sourceGate.read(context, [], text);
  const output = next !== text ? gate.read(next) : null;
  const warning = source ?? output;
  if (warning)
    return (
      <Help
        hint={warning.hint}
        close={warning.hint ? () => (source ? sourceGate : gate).close(warning) : done}
      />
    );
  const lost = missing(text, next);
  return (
    <section className="style-tools">
      <div className="style-line">
        {modes
          .filter((m) => m !== "My own style" || style.trim())
          .map((m) => (
            <Button key={m} aria-pressed={mode === m} disabled={busy} onClick={() => choose(m)}>
              {m}
            </Button>
          ))}
      </div>
      {busy && <output>Checking wording…</output>}
      {failed && <p role="alert">Could not suggest a change. Your words are still here.</p>}
      {!mode && !busy && <p>Choose one change. Your words stay as they are until you use it.</p>}
      {mode && (
        <>
          <div className="style-columns">
            {(["Before", "After"] as const).map((label, index) => (
              <section key={label} aria-label={label}>
                <h3>{label}</h3>
                <p dir="auto" className="style-copy">
                  {parts.map((part, i) =>
                    part.old === part.next || skip.includes(i) ? (
                      part.old
                    ) : index ? (
                      <ins key={i}>{part.next}</ins>
                    ) : (
                      <del key={i}>{part.old}</del>
                    ),
                  )}
                </p>
                <ReadAloudButton id={"style-" + label} text={index ? next : text} />
              </section>
            ))}
          </div>
          {!voice && <p>Reading aloud is unavailable on this device.</p>}
          {proposal === text ? (
            <output>No changes found. Try another option.</output>
          ) : (
            <>
              <details>
                <summary>Choose which changes to use</summary>
                {parts.map((p, i) =>
                  p.old === p.next ? null : (
                    <label key={i}>
                      <input
                        type="checkbox"
                        checked={!skip.includes(i)}
                        onChange={() =>
                          omit(skip.includes(i) ? skip.filter((n) => n !== i) : [...skip, i])
                        }
                      />
                      <bdi>{p.old || "Add"}</bdi> → <bdi>{p.next || "Remove"}</bdi>
                    </label>
                  ),
                )}
              </details>
              {!!lost.length && (
                <p role="alert">
                  Check what is missing or changed: <bdi>{lost.join(", ")}</bdi>
                </p>
              )}
              {error ? (
                <p role="alert">
                  The original changed or this field cannot fit the result. Select again.
                </p>
              ) : (
                next !== text &&
                next.trim() && (
                  <Button
                    className="primary"
                    onClick={() => {
                      if (passage.replace(next)) done();
                      else fail(true);
                    }}
                  >
                    Use {skip.length ? "selected changes" : "it"}
                  </Button>
                )
              )}
            </>
          )}
        </>
      )}
      <Button onClick={done}>Keep original</Button>
      <div className="style-help">
        <HelpDoor />
      </div>
    </section>
  );
}

type Box = HTMLTextAreaElement | HTMLInputElement;
// Use the host editor's normal input event. Never save, submit or send on its behalf.
function change(box: Box, expected: string, value: string) {
  if (
    !box.isConnected ||
    box.matches(":disabled") ||
    box.disabled ||
    box.readOnly ||
    box.value !== expected ||
    (box.maxLength >= 0 && value.length > box.maxLength) ||
    (box instanceof HTMLInputElement && /[\r\n]/.test(value))
  )
    return false;
  const proto =
    box instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(box, value);
  box.dispatchEvent(new Event("input", { bubbles: true }));
  return box.value === value;
}

type RichBox = HTMLElement & { tempoWritingView?: EditorView };

function richPassage(
  view: EditorView,
  remember: (undo: { run: () => boolean }) => void,
): Passage | undefined {
  const { doc, selection } = view.state;
  let { from, to, $from, $to } = selection;
  // Select All includes the paragraph boundary. Preserve the block itself.
  if (
    from === 0 &&
    to === doc.content.size &&
    doc.childCount === 1 &&
    doc.firstChild?.isTextblock
  ) {
    $from = doc.resolve(++from);
    $to = doc.resolve(--to);
  }
  if (selection.empty || !$from.sameParent($to) || !$from.parent.isTextblock) return;
  const selected = doc.slice(from, to);
  // Never flatten a task, link, inline image or a change of formatting.
  if (selected.content.childCount !== 1 || !selected.content.firstChild?.isText) return;
  const original = selected.content.firstChild;
  const text = original.text!;
  return {
    text,
    context: doc.textContent,
    replace(next) {
      if (view.isDestroyed || !view.editable || view.state.doc !== doc || !next) return false;
      const updated = view.state.tr.replaceWith(
        from,
        to,
        view.state.schema.text(next, original.marks),
      );
      view.dispatch(updated);
      const changed = view.state.doc;
      remember({
        run: () => {
          if (view.isDestroyed || !view.editable || view.state.doc !== changed) return false;
          view.dispatch(view.state.tr.replace(from, from + next.length, selected));
          return true;
        },
      });
      return true;
    },
  };
}

export default function Selection({ initial }: { initial: Element }) {
  const { client, uid } = useFlow();
  const first = useRef(true);
  const [pick, select] = useState<Passage>();
  const [open, show] = useState(false);
  const [undo, remember] = useState<{ run: () => boolean }>();
  const [style, load] = useState("");
  const gate = useHelpGate();
  const warning = pick && gate.read(pick.context, [], pick.text);
  const bar = useCallback(
    (node: HTMLElement | null) => {
      const composer = initial.closest('[data-component="Composer"]');
      if (!node || !composer) return;
      const place = () => {
        const top = composer.getBoundingClientRect().top;
        node.style.bottom = Math.max(0, window.innerHeight - top + 8) + "px";
      };
      place();
      const observer = new ResizeObserver(place);
      observer.observe(composer);
      window.addEventListener("resize", place);
      document.addEventListener("scroll", place, true);
      return () => {
        observer.disconnect();
        window.removeEventListener("resize", place);
        document.removeEventListener("scroll", place, true);
      };
    },
    [initial],
  );
  const [stale, flag] = useState(false);
  useEffect(() => {
    if (open) return;
    const host = initial.closest("[data-style-host]");
    function read(box: EventTarget | null) {
      if (!(box instanceof Element) || !host?.contains(box)) return;
      const view =
        box instanceof Element
          ? (box.closest(".ProseMirror") as RichBox | null)?.tempoWritingView
          : undefined;
      if (view) return select(richPassage(view, remember));
      if (
        !(
          box instanceof HTMLTextAreaElement ||
          (box instanceof HTMLInputElement && box.type === "text")
        ) ||
        box.closest(".style-tools") ||
        box.disabled ||
        box.readOnly
      )
        return;
      const start = box.selectionStart ?? 0,
        end = box.selectionEnd ?? 0,
        context = box.value;
      const text = context.slice(start, end);
      if (!text.trim()) return select(undefined);
      // The composer already renders its own inline crisis panel.
      if (
        box.closest('[data-component="Composer"]')?.querySelector('[role=alert] a[href="tel:101"]')
      )
        return select(undefined);
      select({
        text,
        context,
        replace: (replacement) => {
          const value = context.slice(0, start) + replacement + context.slice(end);
          if (!change(box, context, value)) return false;
          remember({ run: () => change(box, value, context) });
          return true;
        },
      });
    }
    function marked(event: Event) {
      read(event.target);
    }
    let frame = 0;
    function rich() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = document.activeElement;
        if (box?.closest(".ProseMirror")) read(box);
      });
    }
    if (first.current) {
      first.current = false;
      read(initial);
    }
    document.addEventListener("selectionchange", rich);
    document.addEventListener("select", marked);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("select", marked);
      document.removeEventListener("selectionchange", rich);
    };
  }, [open, initial]);
  useEffect(() => {
    if (!open || warning) return;
    let active = true;
    client.list(uid, "notes").then(
      (rows) => {
        if (active) load(savedStyle(rows)?.description ?? "");
      },
      () => {
        if (active) load("");
      },
    );
    return () => {
      active = false;
    };
  }, [open, uid, client, warning]);
  const close = () => {
    show(false);
    select(undefined);
    load("");
  };
  if (warning)
    return (
      <aside ref={bar} className="style-tools style-float">
        <Help
          hint={warning.hint}
          close={() => {
            gate.close(warning);
            if (!warning.hint) close();
          }}
        />
      </aside>
    );
  if (open && pick)
    return (
      <Sheet label="Say it better" close={close}>
        <Compare sourceGate={gate} passage={pick} style={style} done={close} />
      </Sheet>
    );
  if (!pick && !undo && !stale) return null;
  return (
    <aside ref={bar} className="style-tools style-float" aria-live="polite">
      {pick && <Button onClick={() => show(true)}>Say it better</Button>}
      {undo && (
        <Button
          onClick={() => {
            flag(!undo.run());
            remember(undefined);
          }}
        >
          Undo wording
        </Button>
      )}
      {stale && "Your text changed. Nothing was replaced."}
      <Button
        onClick={() => {
          close();
          remember(undefined);
          flag(false);
        }}
      >
        Dismiss
      </Button>
    </aside>
  );
}
