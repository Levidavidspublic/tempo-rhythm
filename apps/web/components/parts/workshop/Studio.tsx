"use client";
import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useContext, useState, useEffect } from "react";
import { Drafts } from "../../flow/Pages";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { concern } from "../../../lib/ai/crisis";
import type { Data } from "../../../lib/dashboards/data";
import { move, type Saved } from "../../../lib/dashboards/definition";
import { labels } from "../../../lib/dashboards/words";
import { callFlow } from "../../../lib/insforge/flow/operations";
import {
  formats,
  line,
  previewSchema,
  example,
  preview,
  change,
  asBoard,
  type Format,
  type Sheet,
  type Preview,
  type ArtifactLibrary,
} from "../../../lib/parts/workshop/model";
import { download } from "./export";
import { Paper } from "./Preview";

type RecordPage = { id: string; versions: Sheet[]; links: number; token?: string };
type Entry = { id: string; title: string };
async function request<T>(op: string, args: object = {}): Promise<T> {
  const response = await fetch("/api/flow/workshop", {
    method: "POST",
    headers: { "x-tempo-session": "1", "content-type": "application/json" },
    body: JSON.stringify({ op, ...args }),
  });
  if (!response.ok) throw Error();
  return response.json();
}
export function Studio({ data, library = example }: { data: Data; library?: ArtifactLibrary }) {
  const drafts = useContext(Drafts);
  const scope = (id?: string) => "workshop:" + (id ?? "new");
  const initial = drafts?.pages.get(scope());
  const [format, choose] = useState<Format>(
    () => formats.find((f) => f === initial?.title) ?? "Page"
  );
  const [words, type] = useState(initial?.body ?? "");
  const [pages, list] = useState<Entry[]>([]);
  const [page, set] = useState<RecordPage>();
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [link, showLink] = useState("");
  const [snapshot, freeze] = useState<Preview>();
  const [history, remember] = useState<Sheet[]>([]);
  const [expires, date] = useState(() =>
    new Date(Date.now() + 604800000).toISOString().slice(0, 10)
  );
  const gate = useHelpGate();
  // Use one dismissal for both typing and submitting the exact same draft.
  const warning = gate.read("", [words], words);
  const [confirmed, confirmDraft] = useState<string>();
  const paperGate = useHelpGate();
  function draft(body: string, kind = format) {
    type(body);
    if (!drafts) return;
    const key = scope(page?.id);
    if (body)
      drafts.pages.set(key, {
        body,
        title: kind,
        inline: "",
        base: { title: "", body: "" },
      });
    else drafts.pages.delete(key);
    drafts.flush();
  }
  function open(next?: RecordPage) {
    gate.reset();
    confirmDraft(undefined);
    paperGate.reset();
    set(next);
    type(drafts?.pages.get(scope(next?.id))?.body ?? "");
  }
  const sheet = page?.versions.at(-1);
  const view = sheet && preview(sheet, data);
  const shown = snapshot ?? view;
  const danger = shown && paperGate.read([shown.title, ...shown.lines].join("\n"));
  useEffect(() => {
    request<{ pages: Entry[] }>("list").then(
      (r) => list((old) => (old.length ? old : r.pages)),
      () => say("Could not load your pages. Try again.")
    );
  }, []);
  async function act(work: () => Promise<void>) {
    if (busy || warning) return;
    wait(true);
    say("");
    try {
      await work();
    } catch {
      say(
        "Could not save this step. Your words are still here. Reopen the page or check your connection."
      );
    } finally {
      wait(false);
    }
  }
  function write(next: Sheet, mode: "submit" | "edit" | "copy" | "undo" = "edit") {
    void act(async () => {
      const copy = mode === "copy";
      const saved = await request<RecordPage>("save", {
        id: copy ? undefined : page?.id,
        version: copy ? 0 : (page?.versions.length ?? 0),
        sheet: next,
      });
      remember(
        copy ? [] : mode === "undo" ? history.slice(0, -1) : sheet ? [...history, sheet] : []
      );
      if (mode === "submit") {
        draft("");
        const result = preview(next, data);
        const prompt = paperGate.read([result.title, ...result.lines].join("\n"));
        if (confirmed === words && prompt?.hint) {
          // A Close covers only the submitted words. Live blocks always need
          // their own check, even when a task repeats a line from the draft.
          const typed = words.trim().split(/\r?\n/).map((text) => text.trim());
          const submitted = (text: string, previous?: string) =>
            sheet ? text !== previous && words.trim().endsWith(text) : typed.includes(text);
          const rest = [
            ...(submitted(next.title, sheet?.title) ? [] : [result.title]),
            ...result.lines.filter((_, i) => {
              const row = next.rows[i];
              return !row || !submitted(row.text, sheet?.rows[i]?.text);
            }),
          ];
          if (!concern(rest.join("\n"))) paperGate.close(prompt);
        }
        confirmDraft(undefined);
        gate.reset();
      }
      if (copy) open(saved);
      else set(saved);
      list((old) => [{ id: saved.id, title: next.title }, ...old.filter((p) => p.id !== saved.id)]);
      say("Saved · Version " + saved.versions.length);
      showLink("");
      freeze(undefined);
    });
  }
  function submit() {
    if (warning || busy) return;
    const lines = words.trimEnd().split(/\r?\n/);
    const bad = lines.findIndex((s) => s.trim() && !line.safeParse(s).success);
    if (bad >= 0) {
      say(
        "Line " +
          (bad + 1) +
          " needs plain text. Remove links, code or tabs and keep it under 241 characters."
      );
      return;
    }
    if (sheet && lines.length > 1) {
      say("Line 2 starts another change. Save one line at a time.");
      return;
    }
    try {
      write(sheet ? change(sheet, words) : library.propose(format, words), "submit");
    } catch {
      say(
        "Check the line number and title. Use up to 24 lines and a title of 60 characters or less."
      );
    }
  }

  return (
    <section className="wk" aria-label="Workshop" aria-busy={busy}>
      <header>
        <span>Tempo　/　Workshop</span>
        <svg width="112" height="48" viewBox="0 0 112 48" aria-hidden="true">
          <circle cx="80" cy="15" r="13" fill="currentColor" />
          {[0, 4, 8, 12, 16].map((y) => (
            <path
              key={y}
              transform={`translate(0 ${y})`}
              d="M1 29 Q20 25 36 10 Q44 3 55 14 T111 26"
              stroke="currentColor"
              strokeWidth="2"
              fill="none"
            />
          ))}
        </svg>
      </header>
      {!snapshot && (!danger || warning) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {!sheet && (
            <>
              <h2>What would you like to make?</h2>
              <label>
                Choose a kind
                <select
                  value={format}
                  disabled={busy}
                  onChange={(e) => {
                    const kind = e.target.value as Format;
                    choose(kind);
                    draft(words, kind);
                  }}
                >
                  {formats.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            <bdi>{sheet ? "What would you like to change?" : "Your words"}</bdi>
            <WritingArea
              name="goal"
              dir="auto"
              rows={sheet ? 2 : 4}
              disabled={busy}
              value={words}
              onChange={(e) => {
                confirmDraft(undefined);
                gate.reset();
                draft(e.target.value);
              }}
              placeholder={
                sheet
                  ? "Add tea for Saturday"
                  : format === "Page"
                    ? "Show my week and energy\nCall my sister before her visit"
                    : "A title, then one line for each part"
              }
            />
          </label>
          {warning && (
            <Help
              typing
              hint={warning.hint}
              close={
                warning.hint
                  ? () => {
                      confirmDraft(words);
                      gate.close(warning);
                    }
                  : undefined
              }
            />
          )}
          <p dir="ltr">
            {sheet
              ? "Try “Add milk”, “Change 1 to Tea”, “Rename Visit” or “Remove last”." +
                (sheet.format === "Page" ? " Try “Show goals”." : "")
              : format === "Page"
                ? "Ask for your week, energy, today, calendar or goals. Put a reminder on the next line."
                : "Start with a title. Use one line for each part." +
                  (/Table|Comparison/.test(format) ? " Separate columns with |." : "")}
          </p>
          <button type="submit" className="wkMain" disabled={busy || !words.trim() || !!warning}>
            {sheet ? "Save change" : "Make and save"}
          </button>
        </form>
      )}
      <output>{!warning && message}</output>
      {!warning && !busy && (
        <>
          {!page && pages.length > 0 && (
            <>
              <h3>Open saved work</h3>
              {pages.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() =>
                    act(async () => {
                      const opened = await request<RecordPage>("open", { id: p.id });
                      open(opened);
                      remember(opened.versions.slice(0, -1));
                    })
                  }
                >
                  {p.title}
                </button>
              ))}
            </>
          )}
          {page && sheet && view && (
            <>
              {danger ? (
                <Help
                  hint={danger.hint}
                  close={danger.hint ? () => paperGate.close(danger) : undefined}
                />
              ) : (
                <>
                  <Paper view={snapshot ?? view} />
                  {snapshot ? (
                    <>
                      <label>
                        Link ends at the start of this date (00:00 UTC)
                        <input type="date" value={expires} onChange={(e) => date(e.target.value)} />
                      </label>
                      <button
                        type="button"
                        className="wkMain"
                        onClick={() =>
                          act(async () => {
                            const result = await request<RecordPage>("share", {
                              id: page.id,
                              snapshot,
                              expires,
                            });
                            set(result);
                            freeze(undefined);
                            showLink(location.origin + "/workshop-share#" + result.token);
                          })
                        }
                      >
                        Share only this preview
                      </button>
                      <button type="button" onClick={() => freeze(undefined)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!history.length}
                        onClick={() => write(history[history.length - 1], "undo")}
                      >
                        Undo
                      </button>
                      <button type="button" disabled={!!words} onClick={() => write(sheet, "copy")}>
                        Make a copy
                      </button>
                      <details>
                        <summary>Move or check lines</summary>
                        {sheet.rows.map((r, i) => {
                          function shift(by: number) {
                            const rows = sheet!.rows.slice();
                            rows.splice(i + by, 0, ...rows.splice(i, 1));
                            write({ ...sheet!, rows });
                          }
                          return (
                            <div key={String(i) + r.text}>
                              <span dir="auto">{r.text}</span>
                              {sheet.format === "Checklist" && (
                                <button
                                  type="button"
                                  aria-pressed={r.done}
                                  onClick={() =>
                                    write({
                                      ...sheet,
                                      rows: sheet.rows.map((t) =>
                                        t === r ? { ...t, done: !r.done } : t
                                      ),
                                    })
                                  }
                                >
                                  {r.done ? "Uncheck" : "Check"} {i + 1}
                                </button>
                              )}
                              <button type="button" disabled={!i} onClick={() => shift(-1)}>
                                Up {i + 1}
                              </button>
                              <button
                                type="button"
                                disabled={i === sheet.rows.length - 1}
                                onClick={() => shift(1)}
                              >
                                Down {i + 1}
                              </button>
                            </div>
                          );
                        })}
                        {sheet.board?.blocks.map((b, i) => (
                          <div key={String(i) + b.source}>
                            {labels[b.source]}
                            {([-1, 1] as const).map((by) => (
                              <button
                                type="button"
                                key={by}
                                disabled={!sheet.board?.blocks[i + by]}
                                onClick={() => {
                                  const board = sheet.board;
                                  if (board)
                                    write({
                                      ...sheet,
                                      board: { ...board, blocks: move(board.blocks, i, by) },
                                    });
                                }}
                              >
                                {by === 1 ? "Down" : "Up"} {labels[b.source]}
                              </button>
                            ))}
                          </div>
                        ))}
                      </details>
                      <details>
                        <summary>Versions</summary>
                        {page.versions.map((v, i) => (
                          <button
                            type="button"
                            key={String(i) + v.title}
                            disabled={i === page.versions.length - 1}
                            onClick={() => write(v)}
                          >
                            Restore {i + 1} · {v.title}
                          </button>
                        ))}
                      </details>
                      <details>
                        <summary>Print, save or share</summary>
                        <button type="button" onClick={() => window.print()}>
                          Print or save PDF
                        </button>
                        {(["Word", "Picture"] as const).map((kind) => (
                          <button
                            type="button"
                            key={kind}
                            onClick={() =>
                              download(view, kind).catch(() =>
                                say("Try printing this page instead.")
                              )
                            }
                          >
                            {kind}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const result = previewSchema.safeParse(view);
                            if (!result.success) {
                              const index = result.error.issues[0]?.path[1];
                              const where =
                                typeof index === "number" ? "Line " + (index + 1) : "This preview";
                              say(where + " cannot be shared. Check for links, code or long text.");
                              return;
                            }
                            freeze(view);
                          }}
                        >
                          Preview a link
                        </button>
                        {sheet.board && (
                          <button
                            type="button"
                            onClick={() => {
                              const definition = asBoard(sheet);
                              if (!definition) {
                                say("For a dashboard, keep the text under 151 characters.");
                                return;
                              }
                              void act(async () => {
                                await callFlow<Saved>("dashboards", "save", { definition });
                                say("Saved to Dashboards.");
                              });
                            }}
                          >
                            Copy to Dashboards
                          </button>
                        )}
                      </details>
                      {link && (
                        <label>
                          Read-only link
                          <WritingInput readOnly value={link} onFocus={(e) => e.target.select()} />
                        </label>
                      )}
                    </>
                  )}
                </>
              )}
              {!!page.links && (
                <button
                  type="button"
                  onClick={() =>
                    act(async () => {
                      set(await request("stop", { id: page.id }));
                      showLink("");
                      say("Links stopped.");
                    })
                  }
                >
                  Stop all links ({page.links})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  open();
                  freeze(undefined);
                  showLink("");
                  say("");
                }}
              >
                Back to workshop
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
