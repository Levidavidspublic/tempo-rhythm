export const DRAFT_KEY = "tempo.shell.drafts";

export function draftStorageSafe(fields: Record<string, string>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (/password/i.test(key)) continue;
    clean[key] = value;
  }
  return clean;
}

export function mergeDrafts(
  saved: Record<string, string>,
  incoming: Record<string, string>,
): Record<string, string> {
  return { ...saved, ...draftStorageSafe(incoming) };
}
