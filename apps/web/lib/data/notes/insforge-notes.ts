import getInsforgeClient from "@/lib/insforge/client";

export type PersonalNote = {
  id: string;
  title: string;
  body: string;
  updated_at: number;
};

function notes() {
  const client = getInsforgeClient();
  if (!client) throw new Error("Notes connection unavailable");
  return client.database.from("notes");
}

export async function readPersonalNotes(uid: string, id?: string): Promise<PersonalNote[]> {
  const rows: PersonalNote[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const query = notes().select("id,title,body,updated_at").eq("user_id", uid).is("deleted_at", null);
    const { data, error } = await (id
      ? query.eq("id", id)
      : query.order("updated_at", { ascending: false }).order("id", { ascending: true })
          .range(offset, offset + pageSize - 1));
    if (error || !Array.isArray(data)) throw new Error("Could not read notes");
    rows.push(...(data as PersonalNote[]));
    if (id || data.length < pageSize) return rows;
  }
}

export async function createPersonalNote(uid: string, id: string, title: string, body: string) {
  const now = Date.now();
  const { data, error } = await notes()
    .insert({
      id,
      user_id: uid,
      title,
      body,
      created_at: now,
      updated_at: now,
    })
    .select("id,title,body,updated_at")
    .single();
  if (!error && data) return data as PersonalNote;
  // A lost response can follow a committed insert. Never replace that note on retry.
  const [existing] = await readPersonalNotes(uid, id);
  if (!existing) throw new Error("Could not create note");
  return existing;
}

export async function updatePersonalNote(
  uid: string,
  original: PersonalNote,
  title: string,
  body: string,
  updatedAt = Math.max(Date.now(), original.updated_at + 1)
) {
  const { data, error } = await notes()
    .update({ title, body, updated_at: updatedAt })
    .eq("user_id", uid)
    .eq("id", original.id)
    .eq("updated_at", original.updated_at)
    .is("deleted_at", null)
    .select("id,title,body,updated_at")
    .single();
  if (error || !data) throw new Error("Could not update this version of the note");
  return data as PersonalNote;
}
