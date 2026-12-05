"use client";

import { useCallback } from "react";
import getInsforgeClient from "@/lib/insforge/client";
import { useInsforgeSession } from "@/lib/insforge/session";
import { type TimeBlockAction, writeTimeBlock } from "./insforge-time-blocks";

export function useInsforgeTimeBlockActions() {
  const session = useInsforgeSession();
  return useCallback(async (intent: TimeBlockAction) => {
    if (session.status !== "signedIn") throw new Error("Sign in to change a time block");
    const client = getInsforgeClient();
    if (!client) throw new Error("InsForge is unavailable");
    return writeTimeBlock((name, args) => client.database.rpc(name, args), intent);
  }, [session]);
}
