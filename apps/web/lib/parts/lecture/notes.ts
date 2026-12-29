export type Line = { at: number; text: string; mark?: boolean; draft?: boolean; yes?: boolean; sensitive?: boolean };
export type Row = Line & { id: number };

export function clock(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
}

export function recent(lines: Line[], now: number) {
  return lines.filter(l => !l.mark && l.at >= now - 120 && l.at <= now).slice(-3);
}

export function catchUp(lines: Line[], now: number) {
  const window = lines.filter(l => !l.mark && l.at >= now - 120 && l.at <= now);
  if (window.length <= 3) return window;
  const groups: Line[] = [];
  for (let i = 0; i < 3; i++) {
    const part = window.slice(Math.floor(i * window.length / 3), Math.floor((i + 1) * window.length / 3));
    groups.push({ at: part[0].at, text: part.map(l => l.text).join(" ") });
  }
  return groups;
}

// A bounded extractive example. Keep the original words, even for proposed tasks.
export interface StudyNotes {
  add(row: Row): void;
  summary: Row[];
  words: string[];
  tasks: Row[];
}
export function exampleNotes(): StudyNotes {
  const first: Row[] = [];
  const marked: Row[] = [];
  const tasks: Row[] = [];
  const words = new Set<string>();
  let last: Row | undefined;
  let pending = false;
  return {
    add(row) {
      if (row.sensitive) return;
      if (row.mark) {
        if (last && marked.length < 3 && !marked.includes(last)) marked.push(last);
        pending = !last;
        return;
      }
      last = row;
      if (pending) marked.push(row);
      pending = false;
      if (first.length < 2) first.push(row);
      if (tasks.length < 30 && /\b(read|bring|finish|submit|review|prepare|practice|remember|send|write|complete)\b|להגיש|לקרוא|להכין|לכתוב|לשלוח/iu.test(row.text)) tasks.push(row);
      if (words.size < 8) {
        for (const word of row.text.match(/\p{L}{5,}/gu) ?? []) {
          if (!/^(about|their|there|which|remember|please|these|bring|finish|write|review|submit|prepare)$/i.test(word)) words.add(word.toLowerCase());
          if (words.size === 8) break;
        }
      }
    },
    get summary() { return [...new Set([...marked, ...first, ...(last ? [last] : [])])].slice(0, 3); },
    get words() { return [...words]; },
    tasks,
  };
}
