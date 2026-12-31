export function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return "";
  }
}

export function isAuthPath(path: string): boolean {
  return path === "/sign-in" || path === "/sign-up" || path === "/verify";
}

export function signedOut(previousUrl: string, nextUrl: string): boolean {
  const previous = pathOf(previousUrl);
  const next = pathOf(nextUrl);
  if (!previous || isAuthPath(previous)) return false;
  return next === "/sign-in";
}

export type ClearPlan = {
  notifications: true;
  drafts: true;
  webStorage: true;
  cache: true;
  share: true;
};

export function clearOnSignOut(): ClearPlan {
  return { notifications: true, drafts: true, webStorage: true, cache: true, share: true };
}
