"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  createPersonalNote,
  type PersonalNote,
  readPersonalNotes,
  updatePersonalNote,
} from "@/lib/data/notes/insforge-notes";
import { useInsforgeSession } from "@/lib/insforge/session";

type CreateAttempt = { id: string; title: string; body: string };
// Tab memory survives a transient approval gate remount. A reload clears it.
const creating = new Map<string, CreateAttempt>();
const editing = new Map<string, { original: PersonalNote; title: string; body: string }>();
const savedVersions = new Map<string, PersonalNote>();
const savedListeners = new Set<() => void>();
function subscribeToSaves(listener: () => void) {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}

export function SaveNewNote({
  title,
  body,
  template,
  onSaving,
}: {
  title: string;
  body: string;
  template: number;
  onSaving: (saving: boolean) => void;
}) {
  const { lang } = useLocale();
  const he = lang === "he";
  const session = useInsforgeSession();
  const router = useRouter();
  const busy = useRef(false);
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  async function save() {
    if (session.status !== "signedIn" || busy.current) return;
    busy.current = true;
    setStatus("saving");
    onSaving(true);
    try {
      const url = new URL(window.location.href);
      let draftId = url.searchParams.get("draft");
      if (!draftId) {
        draftId = crypto.randomUUID();
        url.searchParams.set("draft", draftId);
        window.history.replaceState(window.history.state, "", url);
      }
      const key = JSON.stringify([session.uid, draftId, template]);
      const attempt = creating.get(key) ?? { id: crypto.randomUUID(), title, body };
      creating.set(key, attempt);
      const record = await createPersonalNote(session.uid, attempt.id, attempt.title, attempt.body);
      if (record.body !== body || record.title !== title) {
        if (record.body !== attempt.body || record.title !== attempt.title)
          throw new Error("Created note has changed");
        await updatePersonalNote(session.uid, record, title, body);
      }
      creating.delete(key);
      router.push(`/notes/${attempt.id}`);
    } catch {
      busy.current = false;
      onSaving(false);
      setStatus("error");
    }
  }
  return (
    <>
      <button
        type="button"
        className="tp-btn tp-btn--primary"
        disabled={session.status !== "signedIn" || status === "saving"}
        onClick={save}
      >
        {he ? "שמירת הדף" : "Save page"}
      </button>
      {status === "error" && (
        <p role="alert">
          {he ? "השמירה נכשלה. הטיוטה עדיין כאן." : "Could not save. Your draft is still here."}
        </p>
      )}
    </>
  );
}

export function InsforgeNotes({ id }: { id?: string }) {
  const session = useInsforgeSession();
  const [retry, setRetry] = useState(0);
  if (session.status !== "signedIn") return null;
  return (
    <PersonalNotesView
      key={JSON.stringify([session.uid, id, retry])}
      uid={session.uid}
      id={id}
      onRetry={() => setRetry((value) => value + 1)}
    />
  );
}

function PersonalNotesView({
  uid,
  id,
  onRetry,
}: {
  uid: string;
  id?: string;
  onRetry: () => void;
}) {
  const { lang } = useLocale();
  const he = lang === "he";
  const [rows, setRows] = useState<PersonalNote[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setError(false);
    readPersonalNotes(uid, id)
      .then((data) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [uid, id]);
  if (error)
    return (
      <main role="alert">
        {he ? "הטעינה נכשלה." : "Could not load notes."}{" "}
        <button type="button" onClick={onRetry}>
          {he ? "ניסיון נוסף" : "Try again"}
        </button>
      </main>
    );
  if (!rows) return <main aria-busy="true">{he ? "בטעינה…" : "Loading notes…"}</main>;
  if (id && rows[0]) return <NoteEditor initial={rows[0]} uid={uid} />;
  return (
    <main className="tp-page" dir={he ? "rtl" : "ltr"}>
      <h1 className="tp-pagehead__title">
        {id ? (he ? "הדף לא נמצא" : "Page not found") : he ? "הדפים שלי" : "My pages"}
      </h1>
      {id ? (
        <Link href="/notes">{he ? "כל הדפים" : "All pages"}</Link>
      ) : (
        <>
          <Link className="tp-btn tp-btn--primary" href="/notes/new">
            {he ? "דף חדש" : "New page"}
          </Link>
          {rows.length ? (
            <ul>
              {rows.map((note) => (
                <li key={note.id}>
                  <Link href={`/notes/${note.id}`}>
                    {note.title || (he ? "ללא כותרת" : "Untitled")}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>{he ? "עדיין אין דפים." : "No pages yet."}</p>
          )}
        </>
      )}
    </main>
  );
}

function NoteEditor({ uid, initial }: { uid: string; initial: PersonalNote }) {
  const { lang } = useLocale();
  const he = lang === "he";
  const key = JSON.stringify([uid, initial.id]);
  const draft = useSyncExternalStore(
    subscribeToSaves,
    () => editing.get(key),
    () => undefined
  );
  const baseline = draft?.original ?? initial;
  const confirmed = useSyncExternalStore(
    subscribeToSaves,
    () => savedVersions.get(key),
    () => undefined
  );
  const original = confirmed && confirmed.updated_at > baseline.updated_at ? confirmed : baseline;
  const title = draft?.title ?? original.title;
  const body = draft?.body ?? original.body;
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const busy = useRef(false);
  async function save() {
    if (busy.current || !title.trim()) return;
    busy.current = true;
    setStatus("saving");
    const entry = editing.get(key);
    try {
      const saved = await updatePersonalNote(uid, entry?.original ?? original, title.trim(), body);
      const latest = editing.get(key);
      if (
        latest === entry ||
        (latest && latest.title === saved.title && latest.body === saved.body)
      )
        editing.delete(key);
      else if (latest && latest.original.updated_at === (entry?.original ?? original).updated_at)
        latest.original = saved;
      savedVersions.set(key, saved);
      for (const listener of savedListeners) listener();
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      busy.current = false;
    }
  }
  return (
    <main className="tp-page" dir={he ? "rtl" : "ltr"}>
      <Link href="/notes">{he ? "כל הדפים" : "All pages"}</Link>
      <h1 className="tp-pagehead__title">{original.title}</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={status === "saving"} className="tp-field">
          <label htmlFor="note-title">{he ? "כותרת" : "Title"}</label>
          <input
            required
            className="tp-input"
            id="note-title"
            value={title}
            onChange={(event) => {
              editing.set(key, {
                original: editing.get(key)?.original ?? original,
                title: event.target.value,
                body,
              });
              for (const listener of savedListeners) listener();
              setStatus("idle");
            }}
          />
          <label htmlFor="note-body">{he ? "תוכן הדף" : "Page text"}</label>
          <textarea
            className="tp-input"
            id="note-body"
            dir="auto"
            rows={12}
            value={body}
            onChange={(event) => {
              editing.set(key, {
                original: editing.get(key)?.original ?? original,
                title,
                body: event.target.value,
              });
              for (const listener of savedListeners) listener();
              setStatus("idle");
            }}
          />
          <button
            type="submit"
            className="tp-btn tp-btn--primary"
            disabled={!title.trim() || (title === original.title && body === original.body)}
          >
            {he ? "שמירה" : "Save changes"}
          </button>
        </fieldset>
      </form>
      {status === "saved" && <output>{he ? "נשמר" : "Saved"}</output>}
      {status === "error" && (
        <p role="alert">
          {he
            ? "השמירה נכשלה. העתיקו את הטיוטה לפני טעינה מחדש."
            : "Could not save this version. Copy your draft before reloading."}
        </p>
      )}
    </main>
  );
}
