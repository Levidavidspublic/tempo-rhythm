import { Suspense } from "react";
import { InsforgeNotes } from "@/components/notes/InsforgeNotes";
import { NotesList } from "@/components/notes-pages/NotesList";
import { DATA_BACKEND } from "@/lib/backend-flag";

export default function Page() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-muted-foreground">Loading your notes.</p>}>
      {DATA_BACKEND === "insforge" ? <InsforgeNotes /> : <NotesList />}
    </Suspense>
  );
}
