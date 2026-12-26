/** Presentation only. Keep the original reply for safety, storage and subsequent prompts.
 * A prefix ending inside a source list must not flash while the next chunk arrives. */
export function answerWords(text: string) {
  if (!text.includes("[")) return text;
  const partial = /[ \t]?\[(?:S\d+[ \t]*,[ \t]*)*(?:S\d*[ \t]*)?$/;
  const complete = /[ \t]?(?:\[S\d+(?:[ \t]*,[ \t]*S\d+)*[ \t]*\][ \t]?)+/g;
  const line = text.replace(partial, "");
  return line.replace(complete, (marks, index) => {
    const after = line[index + marks.length];
    if (!index || !after || /[\s.,!?;:)]/.test(after) || /\s/.test(line[index - 1])) return "";
    return marks.startsWith("[") && marks.endsWith("]") ? "" : " ";
  });
}

/** Isolate the whole menu path so wrapped lines stay in reading order. */
export function answerContent(text: string) {
  const line = answerWords(text);
  if (!line.includes("→")) return line;
  return line.split(/([A-Za-z0-9][A-Za-z0-9 '’→-]*[A-Za-z0-9])/).map((part, i) =>
    i % 2 && part.includes("→") ? <bdi dir="ltr" key={i}>{part}</bdi> : part,
  );
}
