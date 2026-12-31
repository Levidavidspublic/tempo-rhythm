import { isAuthPath, pathOf } from "./signout";

export const SHARE_KEY = "tempo.shell.share";

export type ShareHold = {
  fill: string;
  offered: boolean;
};

export function holdShare(fill: string): ShareHold {
  return { fill, offered: false };
}

export function offerShare(hold: ShareHold | null, pageUrl: string): ShareHold | null {
  if (!hold) return null;
  const path = pathOf(pageUrl);
  if (!path || isAuthPath(path)) return hold;
  return { fill: hold.fill, offered: true };
}

export function shareReady(hold: ShareHold | null, pageUrl: string): string | null {
  if (!hold?.offered) return null;
  return pathOf(pageUrl) === "/brain-dump" ? hold.fill : null;
}

export function clearHeldShare(): null {
  return null;
}
