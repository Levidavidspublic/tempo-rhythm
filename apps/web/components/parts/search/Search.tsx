"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { Drafts } from "@/components/flow/Pages";
import { Area, Button, Field, To, useFlow } from "@/components/flow/ui";
import { useFindResults } from "../../flow/shell/Directory";
import { reason } from "@/lib/insforge/flow/contract";
import {
  groups,
  link,
  matcher,
  shelves,
  suggest,
  type Home,
  type Item,
  type Keep,
  type Store,
} from "@/lib/parts/search/find";
import "./search.css";

async function request<T>(op: string, input = {}): Promise<T> {
  const res = await fetch("/api/flow/search", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ ...input, op }),
  });
  const result = await res.json();
  if (!res.ok) throw { code: result.error };
  return result;
}

const fileLimit = 300 * 1024;

// Keep small files byte for byte. Only send a smaller copy of a large still picture.
async function attachment(file: File): Promise<File | null> {
  if (!file.size) return null;
  if (file.size <= fileLimit) return file;
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)) return null;
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    for (const edge of [2048, 1536, 1024, 768, 512]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const copy = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.82)
      );
      if (copy?.size && copy.size <= fileLimit) {
        const name = /\.jpe?g$/i.test(file.name) ? file.name : file.name.replace(/\.[^.]+$/, "") + ".jpg";
        return new File([copy], name, { type: copy.type });
      }
    }
    return null;
  } finally {
    image.close();
  }
}

async function download(k: Keep) {
  const { file } = await request<{ file: string }>("download", { id: k.id });
  const bytes = Uint8Array.from(atob(file), (c) => c.charCodeAt(0));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  a.download = k.filename ?? "attachment";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function Result({ item, query }: { item: Item; query: string }) {
  const [open, toggle] = useState(false);
  const { parts } = matcher(query);
  function marked(text: string) {
    return parts(text).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : part.text));
  }
  const body = item.body ?? "";
  const matches = parts(body);
  const start = matches.length > 1 ? Math.max(0, matches[0].text.length - 48) : 0;
  const target = (
    {
      Tasks: "tasks",
      Pages: "page",
      Talks: "chat",
      Events: "calendar",
      Habits: "habit",
      Study: "study",
      Saved: null,
    } as const
  )[item.kind];
  return (
    <article>
      <Button className="link" aria-expanded={open} onClick={() => toggle(!open)}>
        <bdi>{marked(item.title)}</bdi>
      </Button>
      {body && (
        <p dir="auto">
          {open ? (
            marked(body)
          ) : (
            <>
              {start > 0 && "…"}
              {marked(body.slice(start, start + 150))}
              {body.length > start + 150 && "…"}
            </>
          )}
        </p>
      )}
      {open && target && (
        <To screen={target} id={item.id}>
          Open {item.kind.toLowerCase()}
        </To>
      )}
    </article>
  );
}

type Undo = {
  label: string;
  op: string;
  input: Record<string, unknown>;
  draft?: { words: string; file?: File };
};
export function Desk({ store = request }: { store?: Store }) {
  const [data, show] = useState<Home>();
  const [keeping, mode] = useState(false);
  const drafts = useContext(Drafts);
  const draftKey = "tempo:search";
  const draft = drafts?.pages.get(draftKey);
  const [query, setQuery] = useState(drafts?.searches?.get(draftKey) ?? draft?.title ?? "");
  const [searched, setSearch] = useState("");
  const [words, setWords] = useState(draft?.body ?? "");
  function edit(title: string, body: string) {
    setQuery(title);
    setWords(body);
    if (!drafts) return;
    if (title) drafts.searches?.set(draftKey, title);
    else drafts.searches?.delete(draftKey);
    if (body) drafts.pages.set(draftKey, { title, body, inline: "", base: { title: "", body: "" } });
    else drafts.pages.delete(draftKey);
    drafts.flush();
  }
  const [file, attach] = useState<File>();
  const [busy, wait] = useState(true);
  const [validation, explain] = useState("");
  const [error, warn] = useState("");
  const [undo, remember] = useState<Undo>();
  const [sortId, choose] = useState("");
  const [proposal, propose] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!busy && refocus.current) {
      refocus.current = false;
      (keeping ? area : field).current?.focus();
    }
  }, [busy, keeping]);
  const gate = useHelpGate();
  const help = keeping ? gate.read(words, [], file?.name) : gate.read(query);

  const failed = useCallback((e: unknown) => {
    const code = reason(e);
    if (["approval", "forbidden", "session"].includes(code)) {
      show(undefined);
      remember(undefined);
      warn("Sign in with an approved account to see your things.");
    } else
      warn(
        code === "conflict"
          ? "This changed elsewhere. Refresh to see it."
          : "We couldn’t finish that. Your words are still here."
      );
    wait(false);
  }, []);

  useEffect(() => {
    let active = true;
    store("home").then(
      (result) => {
        if (active) {
          show(result);
          wait(false);
        }
      },
      (e) => {
        if (active) failed(e);
      }
    );
    return () => {
      active = false;
    };
  }, [store, failed]);

  async function run(op: string, input: Record<string, unknown> = {}, next?: Undo) {
    if (busy || help) return;
    refocus.current = op === "find" || op === "keep";
    wait(true);
    explain("");
    warn("");
    try {
      if (op === "keep" && file) {
        const upload = await attachment(file).catch(() => null);
        if (!upload) {
          explain(file.size ? "Try a JPG photo or a file up to 300 KB." : "Choose a file that isn’t empty.");
          wait(false);
          return;
        }
        const bytes = new Uint8Array(await upload.arrayBuffer());
        input.file = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
        input.filename = upload.name;
      }
      const result = await store(op, input);
      show(result);
      setSearch(op === "find" ? String(input.query) : "");
      choose("");
      if (op === "keep") {
        remember({
          label: "Saved for later.",
          op: "discard",
          input: { id: result.id },
          draft: { words, file },
        });
        edit(query, "");
        attach(undefined);
      } else {
        if (op === "discard" && undo?.draft) {
          edit(query, undo.draft.words);
          attach(undo.draft.file);
        }
        remember(next);
      }
      wait(false);
    } catch (e) {
      failed(e);
    }
  }
  function find(value: string) {
    edit(value, words);
    if (value.trim() && !gate.read(value)) void run("find", { query: value.trim() });
  }
  function clear() {
    edit("", words);
    setSearch("");
    field.current?.focus();
  }
  function change(next: boolean) {
    if (keeping === next) return;
    explain("");
    mode(next);
    setSearch("");
    choose("");
    gate.reset();
    warn("");
    remember(undefined);
  }
  function saved(k: Keep) {
    const url = link(k.words);
    const sorting = sortId === k.id;
    function sort(shelf: string) {
      void run(
        "sort",
        { id: k.id, before: k.shelf, shelf },
        {
          label: "Moved to " + shelf + ".",
          op: "sort",
          input: { id: k.id, shelf: k.shelf, before: shelf },
        }
      );
    }
    const render = (s: string) =>
      searched
        ? matcher(searched)
            .parts(s)
            .map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))
        : s;
    return (
      <article key={k.id}>
        {k.words && (
          <p dir="auto">
            {url ? (
              <a href={url} target="_blank" rel="noopener noreferrer">
                {render(k.words)}
              </a>
            ) : (
              render(k.words)
            )}
          </p>
        )}
        {k.filename && (
          <Button
            className="link"
            onClick={async () => {
              wait(true);
              try {
                await download(k);
                wait(false);
              } catch (e) {
                failed(e);
              }
            }}
          >
            Download <bdi>{render(k.filename)}</bdi>
          </Button>
        )}
        {!sorting ? (
          <Button
            className="text"
            onClick={() => {
              choose(k.id);
              propose(false);
            }}
          >
            Sort · {k.shelf}
          </Button>
        ) : (
          <div>
            {proposal ? <p>Move this to {suggest(k)}?</p> : <p>Where should this go?</p>}
            <div className="find-row">
              {shelves
                .filter((s) => s !== k.shelf && (!proposal || s === suggest(k)))
                .map((s) => (
                  <Button key={s} onClick={() => sort(s)}>
                    {proposal ? "Move to " + s : s}
                  </Button>
                ))}
              {!proposal && suggest(k) !== k.shelf && (
                <Button onClick={() => propose(true)}>Suggest a place</Button>
              )}
              <Button onClick={() => choose("")}>Cancel</Button>
            </div>
          </div>
        )}
      </article>
    );
  }
  const results = !!searched && !keeping && searched === query.trim();
  const { limit, more } = useFindResults(results ? searched : "", data?.items.length ?? 0);
  return (
    <section className="find-desk" aria-label="Find everything">
      <output dir="auto">
        {busy
          ? "One moment…"
          : !help &&
            (validation || error ||
              undo?.label ||
              (results && data
                ? data.items.length === 1
                  ? "1 match"
                  : data.items.length + " matches"
                : ""))}
      </output>
      {!busy && error && !help && <Button onClick={() => run("home")}>Refresh</Button>}
      {data && (
        <fieldset disabled={busy}>
          {!help && (
            <nav aria-label="Search tools" className="find-row">
              <Button aria-pressed={!keeping} onClick={() => change(false)}>
                Find
              </Button>
              <Button aria-pressed={keeping} onClick={() => change(true)}>
                Keep this
              </Button>
            </nav>
          )}
          {!help && undo && !(undo.draft && (words || file)) && (
            <Button onClick={() => run(undo.op, undo.input)}>Undo</Button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (help) return;
              if (!keeping) return find(query);
              if (!words.trim() && !file) return explain("Write a few words or choose a file.");
              void run("keep", { words });
            }}
          >
            {keeping ? (
              <>
                <Area
                  ref={area}
                  label="Text or link"
                  name="goal"
                  value={words}
                  maxLength={20000}
                  onChange={(e) => {
                    explain("");
                    edit(query, e.target.value);
                    warn("");
                    gate.reset();
                  }}
                />
                {file ? (
                  <Button
                    onClick={() => {
                      explain("");
                      attach(undefined);
                      warn("");
                      gate.reset();
                    }}
                  >
                    Remove <bdi>{file.name}</bdi>
                  </Button>
                ) : !help && (
                  <Field
                    label="Picture or file · We shrink large photos. Other files up to 300 KB."
                    type="file"
                    onChange={(e) => {
                      explain("");
                      warn("");
                      attach(e.target.files?.[0]);
                    }}
                  />
                )}
              </>
            ) : (
              <Field
                ref={field}
                label="A word you remember"
                placeholder="Try a word or two"
                type="search"
                name="goal"
                autoComplete="off"
                maxLength={120}
                required
                value={query}
                onChange={(e) => {
                  edit(e.target.value, words);
                  warn("");
                  gate.reset();
                }}
              />
            )}
            {help ? (
              <Help
                typing
                hint={help.hint}
                close={help.hint ? () => gate.close(help) : undefined}
              />
            ) : (
              <Button className="primary" type="submit">
                {keeping ? "Save for later" : "Search"}
              </Button>
            )}
          </form>
          {!help && (
            <>
              {keeping ? (
                data.saved.length ? (
                  shelves.map((s) => {
                    const list = data.saved.filter((k) => k.shelf === s);
                    return list.length ? (
                      <section key={s}>
                        <h2>{s}</h2>
                        {list.map(saved)}
                      </section>
                    ) : null;
                  })
                ) : (
                  <p>Save something here and decide where it goes later.</p>
                )
              ) : results ? (
                data.items.length ? (
                  <>{groups.map((kind) => {
                    const list = data.items.slice(0, limit).filter((item) => item.kind === kind);
                    return list.length ? (
                      <section key={kind}>
                        <h2>{kind}</h2>
                        {list.map((item) => {
                          const keep = kind === "Saved" && data.saved.find((k) => k.id === item.id);
                          return keep ? (
                            saved(keep)
                          ) : (
                            <Result key={item.id} item={item} query={searched} />
                          );
                        })}
                      </section>
                    ) : null;
                  })}{more}</>
                ) : (
                  <div>
                    <p>Try a shorter word or a different spelling.</p>
                    <Button onClick={clear}>Clear search</Button>
                  </div>
                )
              ) : data.terms.length && !query ? (
                <section>
                  <h2>Recent searches</h2>
                  <div className="find-row">
                    {data.terms.map((t) => (
                      <Button key={t} onClick={() => find(t)}>
                        <bdi>{t}</bdi>
                      </Button>
                    ))}
                    <Button
                      className="link"
                      onClick={() =>
                        run(
                          "clear",
                          {},
                          {
                            label: "Searches cleared.",
                            op: "restore",
                            input: { terms: data.terms },
                          }
                        )
                      }
                    >
                      Clear recent searches
                    </Button>
                  </div>
                </section>
              ) : (
                <p>
                  Search your tasks, pages, talks, events, habits, study materials and saved things.
                </p>
              )}
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}

export default function Search() {
  const { uid } = useFlow();
  return <Desk key={uid} />;
}
