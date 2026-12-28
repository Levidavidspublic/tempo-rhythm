import { projectPageText } from "@tempo/utils";
import type { View } from "../ui";

export function searchItems({ tasks, notes }: Pick<View["rows"], "tasks" | "notes">) {
  function item(
    screen: "tasks" | "page",
    row: { _id: string; updatedAt: number; title: string },
    text: string
  ) {
    const words = [row.title.toLowerCase(), text.toLowerCase()];
    return {
      screen,
      id: row._id,
      title: row.title,
      updatedAt: row.updatedAt,
      text,
      matches: (query: string) => words.some((word) => word.includes(query.trim().toLowerCase())),
    };
  }
  return [
    ...tasks.map((task) => item("tasks", task, task.description ?? "")),
    ...notes.map((note) => item("page", note, projectPageText(note.body).searchText)),
  ].sort((a, b) => b.updatedAt - a.updatedAt);
}
