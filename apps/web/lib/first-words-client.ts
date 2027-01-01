"use client";

import { createContext, useMemo, useContext, useEffect, useRef } from "react";
import { VERSION } from "./first-words";
import { checkRefusal, personHeader } from "./insforge/flow/operations";

export async function checkNotice(owner: string, accept = false) {
  const response = await fetch("/api/flow/coach", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1", ...personHeader(owner) },
    body: JSON.stringify({ op: accept ? "accept_first_words" : "first_words", owner, version: VERSION }),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  checkRefusal(response.status, owner);
  if (!response.ok) throw Error("unavailable");
  const row = await response.json();
  if (row.owner !== owner || row.version !== VERSION) throw Error("reload");
  return row.allowed === true;
}

export const NoticeOwner = createContext<string | null>(null);

// Web Speech can leave the browser. Ask before handing it any audio or text.
export function useVoiceCheck() {
  const owner = useContext(NoticeOwner);
  const activeOwner = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    activeOwner.current = owner;
    return () => { activeOwner.current = undefined; };
  }, [owner]);
  return useMemo(() => {
    const active = () => activeOwner.current === owner;
    return Object.assign(async () => {
      return !!owner && await checkNotice(owner).catch(() => false) && active();
    }, { active });
  }, [owner]);
}
