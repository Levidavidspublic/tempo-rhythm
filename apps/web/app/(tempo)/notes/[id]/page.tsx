import { InsforgeNotes } from "@/components/notes/InsforgeNotes";
import { NotesScreen } from "@/components/notes/NotesScreen";
import { DATA_BACKEND } from "@/lib/backend-flag";

type Params = { id: string };

export default async function Page({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  return DATA_BACKEND === "insforge" ? <InsforgeNotes id={id} /> : <NotesScreen noteId={id} />;
}
