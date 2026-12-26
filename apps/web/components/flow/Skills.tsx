import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "./ui";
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
  const [busy, lock] = useState(false);
  const [filter, search] = useState("");
  const [error, warn] = useState("");
  const change = useCallback(async (input: unknown) => {
    lock(true);
    warn("");
    try {
      set((await requestConnection<{ items: Skill[] }>("skills", input)).items);
    } catch {
      warn("Couldn’t update skills. Check the name, description and file size.");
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
  return (
    <section className="paper stack">
      <h2>Skills</h2>
      <p>Import SKILL.md files or a ZIP of skill folders. Reimporting a name updates that skill.</p>
      <p className="quiet">A skill is advice for the coach. It can never save, send or decide something for you.</p>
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
      {error && <p role="alert">{error}</p>}
      <output>{busy ? "Updating…" : list.length + " skills"}</output>
      {list
        .filter((x) => (x.name + " " + x.description).toLowerCase().includes(filter.toLowerCase()))
        .map((x) => (
          <article key={x.id}>
            <h3>{x.name}</h3>
            <p>{x.description}</p>
            {opened === x.id && <SkillText id={x.id} />}
            <div className="line">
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
              <Button
                disabled={busy}
                onClick={() => {
                  if (confirm("Remove " + x.name + "?")) void change({ op: "remove", id: x.id });
                }}
              >
                Remove
              </Button>
            </div>
          </article>
        ))}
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
