import { useCallback, useEffect, useState } from "react";
import { Item, ItemActions, ItemContent, ItemGroup } from "@/components/ui/item";
import { Button, Empty, Field, Loading, Problem } from "./ui";
import { callSelf } from "@/lib/self/client";
import { requestConnection } from "./Connections";

type Skill = { id: string; name: string; description: string; enabled: boolean };
/** What a skill says. It is only text here: nothing in it runs. */
function SkillText({ id }: { id: string }) {
  const [text, set] = useState("Loading…");
  useEffect(() => {
    let live = true;
    callSelf<{ body: string }>("skill", { id }).then(
      (out) => live && set(out.body),
      () => live && set("Couldn’t open this skill. Try again.")
    );
    return () => {
      live = false;
    };
  }, [id]);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: long text scrolls, so the keyboard must reach it
    <p className="self-text" dir="auto" tabIndex={0}>
      {text}
    </p>
  );
}
export function Skills() {
  const [opened, open] = useState("");
  const [list, set] = useState<Skill[]>([]);
  const [busy, lock] = useState(true);
  const [filter, search] = useState("");
  const [error, warn] = useState("");
  const change = useCallback(async (input: { op: string; [key: string]: unknown }) => {
    lock(true);
    warn("");
    try {
      set((await requestConnection<{ items: Skill[] }>("skills", input)).items);
    } catch {
      warn(input.op === "list" ? "Skills didn’t load." : input.op === "import"
        ? "Couldn’t import skills. Check the name, description and file size."
        : "Couldn’t update this skill. Try again.");
    } finally {
      lock(false);
    }
  }, []);
  useEffect(() => {
    void change({ op: "list" });
  }, [change]);
  async function upload(selected: File[]) {
    if (selected.reduce((n, f) => n + f.size, 0) > 4000000)
      return warn("Choose up to 4 MB at a time.");
    const files = await Promise.all(
      selected.map(async (file) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let data = "";
        for (let i = 0; i < bytes.length; i += 8192)
          data += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return { name: file.name, data: btoa(data) };
      })
    );
    await change({ op: "import", files });
  }
  const query = filter.trim().toLowerCase();
  const shown = list.filter((x) => (x.name + " " + x.description).toLowerCase().includes(query));
  return (
    <section className="stack">
      <h2>Skills</h2>
      <p>Skills give the coach steps to follow. They can’t save, send or decide anything for you.</p>
      <p className="quiet">Choose SKILL.md files or a ZIP of skill folders. A matching name updates the existing skill.</p>
      <div className="self-tools">
        <Field
          type="file"
          multiple
          accept=".md,.zip"
          label="Import skills"
          disabled={busy}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) void upload(files).catch(() => warn("Couldn’t read this file."));
          }}
        />
        <Field
          label="Search skills"
          type="search"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {error && <Problem action={{ label: "Reload skills", onClick: () => void change({ op: "list" }) }}>{error}</Problem>}
      {busy && !list.length ? <Loading>Loading skills…</Loading> : !shown.length && !error ? (
        query ? (
          <Empty action={{ label: "Clear search", onClick: () => search("") }}>No skills match your search.</Empty>
        ) : (
          <Empty>Use Import skills to add your first set of instructions.</Empty>
        )
      ) : null}
      {list.length > 0 && <output>{busy ? "Updating…" : `${shown.length} ${shown.length === 1 ? "skill" : "skills"}`}</output>}
      {shown.length > 0 && (
        <ItemGroup aria-label="Your skills">
          {shown.map((x) => (
            <Item key={x.id} role="listitem" aria-current={opened === x.id || undefined}>
              <ItemContent className="basis-64 min-w-0">
                <h3>{x.name}</h3>
                <p>{x.description}</p>
                {opened === x.id && <SkillText id={x.id} />}
              </ItemContent>
              <ItemActions>
                <Button aria-expanded={opened === x.id} onClick={() => open(opened === x.id ? "" : x.id)}>
                  {opened === x.id ? "Close" : "Open"}
                </Button>
                <Button
                  aria-pressed={x.enabled}
                  disabled={busy}
                  onClick={() => void change({ op: "toggle", id: x.id, enabled: !x.enabled })}
                >
                  {x.enabled ? "On" : "Off"}
                </Button>
                <Button className="link"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Remove " + x.name + "?")) void change({ op: "remove", id: x.id });
                  }}
                >
                  Remove
                </Button>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
    </section>
  );
}
export function SkillCoach({ text, apply }: { text: string; apply: (value: string) => void }) {
  const [result, set] = useState<{ name?: string; steps?: string[]; text: string }>();
  const [busy, lock] = useState(false);
  const [error, warn] = useState(false);
  async function plan() {
    lock(true);
    warn(false);
    try {
      set({
        ...(await requestConnection<{ name?: string; steps?: string[] }>("skills", {
          op: "coach",
          text,
        })),
        text,
      });
    } catch {
      warn(true);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="stack">
      <Button disabled={busy || !text.trim()} onClick={() => void plan()}>
        Find a skill for this task
      </Button>
      {error && <p role="alert">Couldn’t check your skills.</p>}
      {result?.text === text &&
        (result.name ? (
          <section>
            <h3>Coach used {result.name}</h3>
            <ol>
              {result.steps?.map((s, i) => (
                <li key={s + i}>{s}</li>
              ))}
            </ol>
            <Button onClick={() => apply(result.steps?.join("\n") || text)}>
              Use steps as draft
            </Button>
          </section>
        ) : (
          <p>No enabled skill matched this task.</p>
        ))}
    </div>
  );
}
