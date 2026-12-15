"use client";

import {
  createTempoBackend,
  gateColumns,
  parseAccountGate,
} from "../../../../packages/utils/src/tempo-backend";
import getInsforgeClient, { makeInsforgeSessionSource } from "./client";
import { useEffect, useState } from "react";
import { isInsforgeE2eMode } from "./e2e-mode";
import { getOwnerRowTransport } from "./owner-row-transport";
import type { InsforgeSession } from "./session";

/** Cookie-backed data operations only. Sign-in and sign-out use SSR actions. */
export async function getWebBackend(
  session = makeInsforgeSessionSource(),
  getClient = getInsforgeClient,
  rpcFetch = fetch
) {
  if (!session || !(await session.getCurrentUser()).data.user) return null;
  const client = getClient();
  if (!client) return null;
  const {
    account,
    updateProfile,
    list,
    create,
    update,
    writeTimeBlock,
    markNotificationRead,
    markAllNotificationsRead,
  } = createTempoBackend(client, rpcFetch, getClient);
  return {
    account,
    updateProfile,
    list,
    create,
    update,
    writeTimeBlock,
    markNotificationRead,
    markAllNotificationsRead,
  };
}

type AccountGate = ReturnType<typeof parseAccountGate>;

type AccountGateResult = AccountGate | { status: "error" } | null;

type SignedIn = Extract<InsforgeSession, { status: "signedIn" }>;

const GATE_REFRESH_MS = 15_000;

export async function readAccountGate(
  session: SignedIn,
  getTransport: () => Pick<
    NonNullable<ReturnType<typeof getOwnerRowTransport>>,
    "select"
  > | null = getOwnerRowTransport
): Promise<AccountGateResult> {
  if (isInsforgeE2eMode()) return null;
  try {
    const transport = getTransport();
    if (!transport) return { status: "error" };
    const rows = await transport.select(
      { table: "account_gate", uid: session.uid },
      { select: gateColumns, filters: [] }
    );
    return parseAccountGate(rows, session);
  } catch {
    return { status: "error" };
  }
}

export function useAccountGate(session: InsforgeSession): AccountGateResult | undefined {
  const [snapshot, setSnapshot] = useState<{ session: SignedIn; gate: AccountGateResult }>();

  useEffect(() => {
    if (session.status !== "signedIn" || isInsforgeE2eMode()) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      const gate = await readAccountGate(session);
      if (stopped) return;
      setSnapshot({ session, gate });
      timer = setTimeout(() => void refresh(), GATE_REFRESH_MS);
    };
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [session]);

  if (session.status === "signedOut" || isInsforgeE2eMode()) return null;
  return snapshot?.session === session ? snapshot.gate : undefined;
}
