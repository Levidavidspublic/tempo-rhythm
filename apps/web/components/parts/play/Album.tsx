import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useContext, useState } from "react";
import { Drafts } from "../../flow/Pages";
import { Button } from "../../flow/ui";
import { HelpDoor } from "../../coach-crisis/HelpDoor";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { kinds, names, type Book, type Stamp } from "../../../lib/parts/play/book";
import { active } from "../../../lib/parts/play/trail";
import { Mark, Print } from "./Print";
import type { Save } from "./Settings";

export function Seal({ stamp }: { stamp: Stamp }) {
  return (
    <span className="play-row">
      <Mark index={kinds.indexOf(stamp.kind)} />
      {names[stamp.kind]}
    </span>
  );
}

export const wordKey = (s: Stamp) => "play:word:" + s.day + ":" + s.id;

export function Word({
  b,
  stamp,
  save,
  close,
  busy,
}: {
  busy: boolean;
  b: Book;
  stamp: Stamp;
  save: Save;
  close: () => void;
}) {
  const drafts = useContext(Drafts);
  const key = wordKey(stamp);
  const [word, type] = useState(() => drafts?.pages.get(key)?.title ?? stamp.word ?? "");
  function keep(text: string, editing: boolean) {
    if (!drafts) return;
    if (text === (stamp.word ?? "")) drafts.pages.delete(key);
    else
      drafts.pages.set(key, {
        title: text,
        body: "",
        inline: editing ? "editing" : "",
        base: { title: "", body: "" },
      });
    drafts.flush();
  }
  const gate = useHelpGate();
  const warning = gate.read(word);
  return (
    <>
      <label>
        A word of your own
        <WritingInput
          disabled={busy}
          dir="auto"
          maxLength={80}
          value={word}
          onChange={(e) => {
            type(e.target.value);
            keep(e.target.value, true);
          }}
        />
      </label>
      {warning ? (
        <Help
          typing
          hint={warning.hint}
          close={warning.hint ? () => gate.close(warning) : undefined}
        />
      ) : (
        <>
          <HelpDoor />
          <Button
            disabled={busy}
            className="primary"
            onClick={() =>
              save(
                { ...b, stamps: b.stamps.map((s) => (s.id === stamp.id ? { ...s, word } : s)) },
                () => {
                  drafts?.pages.delete(key);
                  drafts?.flush();
                  close();
                }
              )
            }
          >
            Save word
          </Button>
        </>
      )}
      <Button
        disabled={busy}
        onClick={() => {
          keep(word, false);
          close();
        }}
      >
        Cancel
      </Button>
    </>
  );
}

export function Album({ b, save, edit }: { b: Book; save: Save; edit: (stamp: Stamp) => void }) {
  const stamps = active(b).reverse();
  return (
    <>
      {b.settings.stamps && (
        <details>
          <summary>My stamps</summary>
          {!stamps.length && <p>Your first step can be a pause.</p>}
          <ol>
            {stamps.map((s) => (
              <li key={s.id}>
                <Seal stamp={s} />
                <time dateTime={s.day}>{s.day}</time>
                {s.word && <bdi>{s.word}</bdi>}
                <Button onClick={() => edit(s)}>{s.word ? "Edit word" : "Add a word"}</Button>
              </li>
            ))}
          </ol>
        </details>
      )}
      {b.pages.map((road, i) => (
        <details key={road + String(i)} className="play-page-print">
          <summary>Saved page · {road}</summary>
          <Print road={road} position={30} />
          <div className="play-row">
            <Button
              onClick={(e) => {
                const el = e.currentTarget.closest("details");
                el?.classList.add("printing");
                window.print();
                el?.classList.remove("printing");
              }}
            >
              Print page
            </Button>
            <Button onClick={() => save({ ...b, pages: b.pages.filter((_, n) => n !== i) })}>
              Delete page
            </Button>
          </div>
        </details>
      ))}
    </>
  );
}
