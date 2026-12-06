"use client";

import { useEffect, useRef, useState } from "react";
import { getPostAuthDestination } from "@/components/auth/SignInForm";
import { useLocale } from "@/components/providers/LocaleProvider";
import { StateError, StateLoading } from "@/components/settings/states";
import getInsforgeClient from "@/lib/insforge/client";
import { useInsforgeSession } from "@/lib/insforge/session";
import { OnboardingSteps } from "./OnboardingFlow";

function database() {
  const client = getInsforgeClient();
  if (!client) throw new Error("InsForge unavailable");
  return client.database;
}

async function loadSetup(uid: string) {
  const db = database();
  const profile = await db
    .from("profiles")
    .select("name,full_name,onboarded_at")
    .eq("user_id", uid)
    .single();
  if (profile.error || !profile.data) throw new Error("Could not load profile");
  const coach = profile.data.onboarded_at
    ? { data: null, error: null }
    : await db
        .from("coach_settings")
        .select("id,dial")
        .eq("user_id", uid)
        .is("deleted_at", null)
        .maybeSingle();
  if (coach.error) throw new Error("Could not load coach settings");
  return {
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

function OwnerSetup({ uid, retry }: { uid: string; retry: () => void }) {
  const { lang } = useLocale();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadSetup>>>();
  const [failed, setFailed] = useState(false);
  const note = useRef<{ id: string; updatedAt: number } | null>(null);
  const [destination, setDestination] = useState("/today");
  useEffect(() => {
    let active = true;
    const next = getPostAuthDestination(new URLSearchParams(window.location.search).get("next"));
    const pathname = decodeURIComponent(new URL(next, window.location.origin).pathname);
    setDestination(/^\/onboarding(?:\/|$)/i.test(pathname) ? "/today" : next);
    loadSetup(uid)
      .then((value) => {
        if (active) setData(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [uid]);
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
      setCoachDial={({ dial }) => writeOwnerSetting(uid, "coach_settings", { dial })}
      completeOnboarding={async ({ fullName }) => {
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
        const existing = note.current ?? { id: crypto.randomUUID(), updatedAt: Date.now() };
        note.current = existing;
        const now = existing.updatedAt;
        const result = await db
          .from("notes")
          .insert({ user_id: uid, id: existing.id, title, body, created_at: now, updated_at: now });
        if (result.error) {
          const check = await db
            .from("notes")
            .select("body,updated_at")
            .eq("id", existing.id)
            .eq("user_id", uid)
            .is("deleted_at", null)
            .maybeSingle();
          if (check.error || check.data?.body !== body)
            throw new Error("Could not save setup note");
          existing.updatedAt = check.data.updated_at;
        }
        return existing.id;
      }}
      updateNote={async ({ noteId, body }) => {
        const current = note.current;
        if (!current || current.id !== noteId) throw new Error("Setup note unavailable");
        const updatedAt = Math.max(Date.now(), current.updatedAt + 1);
        const result = await database()
          .from("notes")
          .update({ body, updated_at: updatedAt })
          .eq("id", noteId)
          .eq("user_id", uid)
          .eq("updated_at", current.updatedAt)
          .is("deleted_at", null)
          .select("id")
          .single();
        if (result.error || !result.data) throw new Error("Could not update setup note");
        current.updatedAt = updatedAt;
      }}
    />
  );
}
