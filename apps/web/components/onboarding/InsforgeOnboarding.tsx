"use client";

import { useEffect, useRef, useState } from "react";
import { getPostAuthDestination } from "@/components/auth/SignInForm";
import { useLocale } from "@/components/providers/LocaleProvider";
import { StateError, StateLoading } from "@/components/settings/states";
import getInsforgeClient from "@/lib/insforge/client";
import { useInsforgeSession } from "@/lib/insforge/session";
import { DIAL_DEFAULT } from "@/lib/settings/dial";
import { OnboardingSteps } from "./OnboardingFlow";

function database() {
  const client = getInsforgeClient();
  if (!client) throw new Error("InsForge unavailable");
  return client.database;
}

function readCoach(uid: string) {
  return database()
    .from("coach_settings")
    .select("id,dial")
    .eq("user_id", uid)
    .is("deleted_at", null)
    .maybeSingle();
}

async function loadSetup(uid: string) {
  const db = database();
  const profile = await db
    .from("profiles")
    .select("name,full_name,onboarded_at")
    .eq("user_id", uid)
    .single();
  if (profile.error || !profile.data) throw new Error("Could not load profile");
  const coach = profile.data.onboarded_at ? { data: null, error: null } : await readCoach(uid);
  if (coach.error) throw new Error("Could not load coach settings");
  const preferences = profile.data.onboarded_at
    ? { data: null, error: null }
    : await db
        .from("user_preferences")
        .select("locale")
        .eq("user_id", uid)
        .is("deleted_at", null)
        .maybeSingle();
  if (preferences.error) throw new Error("Could not load saved language");
  return {
    locale: preferences.data?.locale,
    profile: {
      greetingName: profile.data.full_name || profile.data.name || "",
      onboardedAt: profile.data.onboarded_at,
    },
    coach: coach.data ? { dial: coach.data.dial } : null,
  };
}

async function writeOwnerSetting(
  uid: string,
  table: "coach_settings" | "user_preferences",
  patch: { dial: number } | { locale: "en" | "he" }
) {
  const db = database();
  const writable = table === "coach_settings" ? { ...patch, updated_at: Date.now() } : patch;
  async function updateExisting() {
    const result = await db
      .from(table)
      .update(writable)
      .eq("user_id", uid)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (result.error) throw new Error("Could not update preference");
    return Boolean(result.data);
  }
  if (await updateExisting()) return;
  const row =
    table === "coach_settings"
      ? { ...writable, user_id: uid, created_at: Date.now() }
      : { ...patch, user_id: uid };
  const { error } = await db.from(table).insert(row);
  if (error && !(await updateExisting())) throw new Error("Could not save preference");
}

export function InsforgeOnboarding() {
  const session = useInsforgeSession();
  const [retry, setRetry] = useState(0);
  if (session.status !== "signedIn") return <StateLoading label="set.onb.loading" rows={3} />;
  return (
    <OwnerSetup
      uid={session.uid}
      key={session.uid + retry}
      retry={() => setRetry((value) => value + 1)}
    />
  );
}

type NoteAttempt = {
  id: string;
  updatedAt: number;
  body: string;
  pending?: Map<number, string>;
};

async function syncSetupNote(uid: string, attempt: NoteAttempt, body: string) {
  const table = database().from("notes");
  const observed = await table
    .select("body,updated_at")
    .eq("user_id", uid)
    .eq("id", attempt.id)
    .is("deleted_at", null)
    .single();
  if (observed.error || !observed.data) throw new Error("Setup note unavailable");
  const row = observed.data;
  if (attempt.pending?.has(row.updated_at) && attempt.pending.get(row.updated_at) === row.body) {
    attempt.updatedAt = row.updated_at;
    attempt.body = row.body;
    attempt.pending = undefined;
  }
  if (attempt.updatedAt !== row.updated_at || attempt.body !== row.body)
    throw new Error("Setup note changed");
  if (row.body === body && !attempt.pending?.size) return;
  attempt.pending ??= new Map();
  const pending = attempt.pending;
  let version = Math.max(Date.now(), attempt.updatedAt + 1);
  while (pending.has(version)) version++;
  pending.set(version, body);
  const result = await table
    .update({ body, updated_at: version })
    .eq("user_id", uid)
    .eq("id", attempt.id)
    .eq("updated_at", attempt.updatedAt)
    .is("deleted_at", null)
    .select("id")
    .single();
  if (result.error || !result.data) throw new Error("Could not update setup note");
  attempt.updatedAt = version;
  attempt.body = body;
  attempt.pending = undefined;
}

function OwnerSetup({ uid, retry }: { uid: string; retry: () => void }) {
  const { lang, setLang } = useLocale();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadSetup>>>();
  const [failed, setFailed] = useState(false);
  const note = useRef<NoteAttempt | null>(null);
  const savedDial = useRef(false);
  const [destination, setDestination] = useState("/today");
  useEffect(() => {
    let active = true;
    const next = getPostAuthDestination(new URLSearchParams(window.location.search).get("next"));
    const pathname = decodeURIComponent(new URL(next, window.location.origin).pathname);
    setDestination(/^\/onboarding(?:\/|$)/i.test(pathname) ? "/today" : next);
    loadSetup(uid)
      .then((value) => {
        if (active) {
          if (value.locale === "en" || value.locale === "he") setLang(value.locale);
          setData(value);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [uid, setLang]);
  if (failed)
    return (
      <StateError
        title="set.profile.errorTitle"
        body="set.profile.errorBody"
        onRetry={retry}
        heading="h1"
      />
    );
  if (!data) return <StateLoading label="set.onb.loading" rows={3} />;
  return (
    <OnboardingSteps
      profile={data.profile}
      coach={data.coach}
      destination={destination}
      setCoachDial={async ({ dial }) => {
        await writeOwnerSetting(uid, "coach_settings", { dial });
        savedDial.current = true;
      }}
      completeOnboarding={async ({ fullName }) => {
        if (!data.coach && !savedDial.current) {
          const now = Date.now();
          const created = await database()
            .from("coach_settings")
            .insert({ user_id: uid, dial: DIAL_DEFAULT, created_at: now, updated_at: now });
          if (created.error && !(await readCoach(uid)).data)
            throw new Error("Could not save coach dial");
          savedDial.current = true;
        }
        await writeOwnerSetting(uid, "user_preferences", { locale: lang });
        const now = Date.now();
        const result = await database()
          .from("profiles")
          .update({
            ...(fullName ? { full_name: fullName } : {}),
            onboarded_at: now,
            updated_at: now,
          })
          .eq("user_id", uid)
          .is("onboarded_at", null)
          .select("onboarded_at")
          .maybeSingle();
        if (result.error) throw new Error("Could not complete setup");
        if (!result.data && !(await loadSetup(uid)).profile.onboardedAt)
          throw new Error("Profile unavailable");
      }}
      createNote={async ({ title, body }) => {
        const db = database();
        const existing = note.current ?? { id: crypto.randomUUID(), updatedAt: Date.now(), body };
        note.current = existing;
        const now = existing.updatedAt;
        const result = await db.from("notes").insert({
          user_id: uid,
          id: existing.id,
          title,
          body: existing.body,
          created_at: now,
          updated_at: now,
        });
        if (result.error) {
          await syncSetupNote(uid, existing, body);
        } else if (existing.body !== body) {
          await syncSetupNote(uid, existing, body);
        }
        return existing.id;
      }}
      updateNote={async ({ noteId, body }) => {
        const current = note.current;
        if (!current || current.id !== noteId) throw new Error("Setup note unavailable");
        await syncSetupNote(uid, current, body);
      }}
    />
  );
}
