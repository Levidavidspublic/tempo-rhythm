// Operations of the keys area (docs/specs/tempo-wave/wave3.md): the provider list, and whose key answered.
// No key passes here. Adding, testing, replacing and removing live at /api/ai-keys.
// SQL: insforge/migrations/20261225130000_keys-replace.sql.
import "../../../ai/fakes/keys";
import { PRESETS, serverKey } from "../../../ai/byok";
import { type AreaHandler, flowSql } from "./proposals";

export type ProviderKey = { id: string; label: string; hint: string; models: string[]; createdAt: number };
export type ProviderRow = {
  id: string;
  name: string;
  connected: boolean;
  /** Only the ways that work today. No provider here offers a sign-in to a hosted app like this one. */
  ways: ("key" | "sign_in")[];
  /** Newest first. */
  keys: ProviderKey[];
};

/** Every provider with the person's keys under it, connected first. */
export function providerRows(saved: (ProviderKey & { provider: string })[], canSave: boolean): ProviderRow[] {
  const known = new Set(PRESETS.map((p) => p.id));
  // A provider that left the list keeps its row while someone has a key for it.
  const gone = [...new Set(saved.map((k) => k.provider))].filter((id) => !known.has(id));
  const rows = [...PRESETS, ...gone.map((id) => ({ id, name: id }))].map(({ id, name }): ProviderRow => {
    const keys = saved.filter((k) => k.provider === id).map(({ provider: _, ...key }) => key);
    return { id, name, connected: keys.length > 0, ways: canSave && known.has(id) ? ["key"] : [], keys };
  });
  return [...rows.filter((r) => r.connected), ...rows.filter((r) => !r.connected)];
}

export const keys: AreaHandler = async ({ u, op, input, db }) => {
  const out = await flowSql(db, "flow_keys", u, op, input);
  if (op !== "providers") return out;
  const canSave = await serverKey(process.env).then(
    () => true,
    () => false
  );
  return { providers: providerRows(out.keys as Parameters<typeof providerRows>[0], canSave) };
};
