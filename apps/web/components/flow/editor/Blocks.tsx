import { useLayoutEffect, useRef, useState } from "react";
import { GripVertical } from "lucide-react";
import { insideFence, markdownBlocks, moveBlock, pageLink } from "@/lib/insforge/flow/markdown";
import { Area, Button, Field, Select, To, useFlow } from "../ui";

export function Blocks({ body, change }: { body: string; change: (text: string) => void }) {
  const blocks = markdownBlocks(body);
  const root = useRef<HTMLDivElement>(null);
  const caret = useRef<{ index: number; offset: number } | null>(null);
  useLayoutEffect(() => {
    const pending = caret.current;
    if (!pending) return;
    caret.current = null;
    const field = root.current?.querySelectorAll(".page-block")[pending.index]
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>("textarea, input:not([type=checkbox])");
    field?.focus();
    field?.setSelectionRange(pending.offset, pending.offset);
  }, [body]);
  const [announcement, announce] = useState("");
  const [target, aim] = useState<number>();
  function move(from: number, to: number) {
    if (to < 0 || to >= blocks.length || from === to) return;
    change(moveBlock(blocks, from, to).join("\n\n"));
    announce(`Block moved to position ${to + 1}.`);
    root.current?.querySelectorAll<HTMLButtonElement>(".page-grip")[to]?.focus();
  }
  function edit(index: number, value: string) {
    const next = blocks.slice();
    next[index] = value;
    change(next.join("\n\n"));
  }
  return (
    <div ref={root} className="page-sheet">
      <small>Drag a handle or use its arrow keys.</small>
      <output>{announcement}</output>
      {blocks.map((text, i) => {
        const check = /^- \[([ xX])\] (.*)$/.exec(text);
        return (
          <div className="page-block" key={i} data-block={i} data-target={target === i}>
            <Button
              className="page-grip"
              aria-label={`Move block ${i + 1}`}
              title="Drag or use the up and down arrows"
              onKeyDown={(e) => {
                if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                e.preventDefault();
                move(i, i + (e.key === "ArrowUp" ? -1 : 1));
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                aim(i);
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const hit = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest<HTMLElement>("[data-block]");
                if (hit && root.current?.contains(hit)) aim(Number(hit.dataset.block));
              }}
              onPointerCancel={() => aim(undefined)}
              onPointerUp={() => {
                if (target !== undefined) move(i, target);
                aim(undefined);
              }}
            >
              <GripVertical size={18} aria-hidden="true" />
            </Button>
            {check ? (
              <>
                <input
                  type="checkbox"
                  aria-label={check[2] || "Mark done"}
                  checked={check[1] !== " "}
                  onChange={(e) =>
                    edit(i, "- [" + (e.target.checked ? "x" : " ") + "] " + check[2])
                  }
                />
                <Field
                  label="Checklist item"
                  value={check[2]}
                  onKeyDown={(e) => {
                    if (!check[2] && e.key === "Backspace") {
                      e.preventDefault();
                      caret.current = { index: i, offset: 0 };
                      edit(i, "");
                    }
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      edit(i, text + "\n\n- [ ] ");
                      requestAnimationFrame(() =>
                        root.current
                          ?.querySelectorAll(".page-block")
                          [i + 1]?.querySelector<HTMLInputElement>("input:not([type=checkbox])")
                          ?.focus()
                      );
                    }
                  }}
                  onChange={(e) => edit(i, text.slice(0, 6) + e.target.value)}
                />
              </>
            ) : (
              <Area
                label="Markdown"
                rows={2}
                placeholder="Write here…"
                value={text}
                onChange={(e) => {
                  const { value, selectionStart } = e.currentTarget;
                  if (/^- \[[ xX]\] .*$/.test(value)) {
                    caret.current = { index: i, offset: Math.max(0, selectionStart - 6) };
                  }
                  edit(i, value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !text && blocks.length > 1) {
                    e.preventDefault();
                    change(blocks.filter((_, index) => index !== i).join("\n\n"));
                    return;
                  }
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  const { selectionStart, selectionEnd } = e.currentTarget;
                  if (insideFence(text, selectionStart)) return;
                  e.preventDefault();
                  const next = blocks.slice();
                  next.splice(i, 1, text.slice(0, selectionStart), text.slice(selectionEnd));
                  change(next.join("\n\n"));
                  requestAnimationFrame(() =>
                    root.current
                      ?.querySelectorAll(".page-block")
                      [i + 1]?.querySelector("textarea")
                      ?.focus()
                  );
                }}
              />
            )}
          </div>
        );
      })}
      <div className="line">
        <Button onClick={() => change(body ? body + "\n\n" : "")}>Text block</Button>
        <Button onClick={() => change((body ? body + "\n\n" : "") + "- [ ] ")}>Checklist</Button>
      </div>
    </div>
  );
}

export function PageLinks({
  id,
  body,
  change,
}: {
  id: string;
  body: string;
  change?: (text: string) => void;
}) {
  const { rows } = useFlow();
  const others = rows.notes.filter((n) => n._id !== id);
  const linked = others.filter((n) => body.includes("](/notes/" + n._id));
  const back = others.filter((n) => n.body.includes("](/notes/" + id));
  return (
    <>
      {change && others.length > 0 && (
        <Select
          label="Link a page"
          value=""
          items={{
            "": "Choose a page",
            ...Object.fromEntries(others.map((n) => [n._id, n.title])),
          }}
          onChange={(e) => {
            const note = others.find((n) => n._id === e.target.value);
            if (note) change((body ? body + "\n\n" : "") + pageLink(note._id, note.title));
          }}
        />
      )}
      {linked.length > 0 && (
        <div className="line">
          <h3>Links</h3>
          {linked.map((n) => (
            <To key={n._id} screen="page" id={n._id}>
              {n.title}
            </To>
          ))}
        </div>
      )}
      {back.length > 0 && (
        <div className="line">
          <h3>Backlinks</h3>
          {back.map((n) => (
            <To key={n._id} screen="page" id={n._id}>
              {n.title}
            </To>
          ))}
        </div>
      )}
    </>
  );
}
