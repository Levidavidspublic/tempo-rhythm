import {
  type Fields,
  type Row,
  requireValid,
  type Source,
  uuid,
} from './types';
export function proposal(text: string) {
  const rows = text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((sourceLine) => ({
      id: uuid(),
      sourceLine,
      title: sourceLine.trim(),
      decision: 'keep' as 'keep' | 'drop',
    }));
  requireValid(rows.length && rows.length <= 100);
  return rows;
}
export function accepted(rows: ReturnType<typeof proposal>, dueAt: number) {
  return rows
    .filter((r) => r.decision === 'keep')
    .map(({ id, title }) => {
      requireValid(title.trim() && title.trim().length <= 500);
      return { id, title: title.trim(), dueAt };
    });
}
const rank = { high: 0, medium: 1, low: 2 };
export function sorted(tasks: Row<'tasks'>[]) {
  return [...tasks].sort(
    (a, b) =>
      Number(b.flexibility === 'fixed') - Number(a.flexibility === 'fixed') ||
      rank[a.priority] - rank[b.priority] ||
      a.createdAt - b.createdAt ||
      a._id.localeCompare(b._id)
  );
}
export const open = (r: Row<'tasks'>) =>
  r.status === 'todo' || r.status === 'in_progress';
export function linked(task: Row<'tasks'>, project: Row<'notes'>) {
  return (
    project.pageType === 'project' &&
    (task.projectId
      ? task.projectId === project._id ||
        task.projectId === project.title.toLowerCase().replace(/\s+/g, '-')
      : task.projectName === project.title)
  );
}
export function candidates(
  text: string,
  source: Source,
  existing: Fields['memories'][]
) {
  const key = (s: string) =>
    s.trim().normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
  const seen = new Set(existing.map((m) => key(m.content)));
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => {
      const duplicate = seen.has(key(line));
      seen.add(key(line));
      return {
        id: uuid(),
        source,
        duplicate,
        content: line.trim(),
        selected: false,
      };
    });
}
export function elapsed(
  timer: { startedAt: number; pausedAt: number | null; pausedMs: number },
  now: number
) {
  return Math.max(
    0,
    (timer.pausedAt ?? now) - timer.startedAt - timer.pausedMs
  );
}
export function crisis(text: string) {
  const input = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[\u0591-\u05bd\u200b-\u200f]/g, '')
    .replace(/[-\s]+/g, ' ');
  return /suicid|self ?harm|(?:kill|hurt|cut)(?:ing)? myself|end(?:ing)? my life|tak(?:e|ing) my own life|(?:want to|wanna) die|better off dead|no reason to live|don'?t want to (?:live|be alive)|(?:three|3) nights without sleep|להתאבד|התאבדות|אובדנ|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות|פגיעה עצמית|שלושה לילות בלי שינה/.test(
    input
  );
}

export function validPhrase(text: string) {
  return (
    !!text.trim() &&
    !/[\p{Extended_Pictographic}\p{Regional_Indicator}]|\u20e3/u.test(text)
  );
}
