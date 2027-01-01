import { useWriting } from "@/components/coach-crisis/WritingField";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { parseTempoBlocks } from "@tempo/utils";
import { GripVertical } from "lucide-react";
import { pageLink } from "@/lib/insforge/flow/markdown";
import { Area, Button, Select, To, useFlow } from "../ui";
import { AtPicker, Mentioned } from "../../parts/links/Door";
import type { mountPage } from "./page-editor";

type PageEditor = Awaited<ReturnType<typeof mountPage>>;

export function Blocks({ body, change, tick, noteId }: {
  noteId?: string;
  body: string;
  change: (text: string) => void;
  tick?: (id: string) => void;
}) {
  const { rows } = useFlow();
  const notes = useRef(rows.notes);
  useLayoutEffect(() => { notes.current = rows.notes; }, [rows.notes]);
  const toggle = useRef(tick);
  useLayoutEffect(() => { toggle.current = tick; }, [tick]);
  const root = useRef<HTMLDivElement>(null);
  const writing = useWriting(root);
  const editor = useRef<PageEditor | null>(null);
  const source = useRef(body);
  const editingSource = useRef(false);
  const [offsets, layout] = useState<(number | null)[]>([]);
  const [announcement, announce] = useState("");
  const [target, aim] = useState<number>();
  const [notice, setNotice] = useState<{ top: number }>();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [failed, fail] = useState(false);

  useEffect(() => {
    let active = true;
    const host = root.current!;
    const observer = new ResizeObserver(() => {
      if (editor.current) layout(editor.current.handles());
    });
    async function start() {
      const { mountPage } = await import("./page-editor");
      if (!active) return;
      const initial = source.current;
      const page = await mountPage(initial, host, text => {
        if (!active) return;
        source.current = text;
        change(text);
        if (editor.current) layout(editor.current.handles());
      }, id => toggle.current?.(id), y => {
        setNotice({ top: y - host.getBoundingClientRect().top });
      }, id => notes.current.some(note => note._id !== noteId && note.body.includes(id) &&
        parseTempoBlocks(note.body).some(p => p.kind === "valid" && p.block.id === id)));
      if (!active) return void page.destroy();
      editor.current = page;
      if (initial !== source.current) page.load(source.current, initial);
      observer.observe(host);
      layout(page.handles());
    }
    start().catch(() => { if (active) fail(true); });
    return () => {
      active = false;
      observer.disconnect();
      void editor.current?.destroy();
      editor.current = null;
    };
  }, [change, noteId]);

  useLayoutEffect(() => {
    if (source.current === body) return;
    const previous = source.current;
    source.current = body;
    editor.current?.load(body, editingSource.current ? null : previous);
    editingSource.current = false;
    if (editor.current) layout(editor.current.handles());
  }, [body]);

  function move(from: number, to: number) {
    if (offsets[to] == null || from === to) return;
    editor.current?.move(from, to);
    announce(`Block moved to position ${to + 1}.`);
    root.current?.parentElement?.querySelector<HTMLButtonElement>(`[data-block="${to}"]`)?.focus();
  }

  return (
    <div className="page-sheet">
      <small>Drag a handle or use its arrow keys. Type - [ ] for a checklist.</small>
      <output>{announcement}</output>
      {failed && <p role="alert">The editor could not open. Reload to try again.</p>}
      <div className="page-paper">
        <div ref={writing} />
        <AtPicker box={root} />
        {notice && <output className="page-drop-notice" style={notice}>Use cut and paste to move a task.</output>}
        {offsets.map((top, index) => top !== null && (
          <Button
            key={index}
            style={{ top }}
            className="page-grip"
            data-block={index}
            data-target={target === index}
            aria-label={`Move block ${index + 1}`}
            title="Drag or use the up and down arrows"
            onKeyDown={event => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              move(index, index + (event.key === "ArrowUp" ? -1 : 1));
            }}
            onPointerDown={event => {
              event.currentTarget.setPointerCapture(event.pointerId);
              aim(index);
            }}
            onPointerMove={event => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const y = event.clientY - root.current!.getBoundingClientRect().top;
              aim(offsets.findLastIndex(offset => offset !== null && offset <= y));
            }}
            onPointerCancel={() => aim(undefined)}
            onPointerUp={() => {
              if (target !== undefined) move(index, target);
              aim(undefined);
            }}
          >
            <GripVertical size={18} aria-hidden="true" />
          </Button>
        ))}
      </div>
      <div className="line">
        <Button disabled={!offsets.length} onClick={() => editor.current?.add(false)}>Text block</Button>
        <Button disabled={!offsets.length} onClick={() => editor.current?.add(true)}>Checklist</Button>
      </div>
      <details className="page-source">
        <summary>Markdown source</summary>
        <Area
          label="Edit the whole page"
          aria-label="Edit the whole page"
          spellCheck={false}
          value={body}
          onChange={event => {
            editingSource.current = true;
            change(event.target.value);
          }}
        />
        <small>Keep the JSON fences to keep your Tempo blocks.</small>
      </details>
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
      <Mentioned kind="page" id={id} instead={back.length > 0 && (
        <div className="line">
          <h3>Backlinks</h3>
          {back.map((n) => (
            <To key={n._id} screen="page" id={n._id}>
              {n.title}
            </To>
          ))}
        </div>
      )} />
    </>
  );
}
