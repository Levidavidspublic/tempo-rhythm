import {
  parseTempoBlocks,
  serializeTempoBlocks,
  type TempoBlock,
} from '../../../../packages/utils/src/blocks';
import { dayTokens, newBlockId } from '../v3/daily-page';
import { fail, requireValid } from './types';
export { parseTempoBlocks };
const fence = (block: TempoBlock) =>
  '```json tempo\n' + JSON.stringify(block) + '\n```';
export function visible(body: string) {
  return parseTempoBlocks(body)
    .map((s) =>
      s.kind === 'markdown'
        ? s.source
        : s.kind === 'broken'
          ? ''
          : s.block.type === 'task'
            ? s.block.data.title
            : s.block.type === 'template'
              ? s.block.data.name
              : ''
    )
    .join(' ');
}
export function toggleInline(body: string, id: string, now = Date.now()) {
  const parts = parseTempoBlocks(body);
  const segment = parts.find((s) => s.kind === 'valid' && s.block.id === id);
  if (segment?.kind !== 'valid' || segment.block.type !== 'task')
    fail('missing');
  const block = segment.block;
  const done = block.data.status !== 'done';
  segment.source =
    fence({
      ...block,
      data: {
        ...block.data,
        status: done ? 'done' : 'later',
        doneAt: done ? new Date(now).toISOString() : null,
      },
    }) + (segment.source.match(/(\r\n|\r|\n)$/)?.[0] ?? '');
  return serializeTempoBlocks(parts);
}
export function addInline(body: string, title: string) {
  requireValid(title.trim() && title.length <= 500);
  const order = parseTempoBlocks(body).filter(
    (s) => s.kind === 'valid' && s.block.type === 'task'
  ).length;
  return (
    body +
    (body && !body.endsWith('\n') ? '\n' : '') +
    fence({
      v: 1,
      id: newBlockId(),
      type: 'task',
      data: {
        title: title.trim(),
        order,
        durationMin: 15,
        inelastic: false,
        status: 'later',
      },
    }) +
    '\n'
  );
}
export function expand(
  body: string,
  date: string,
  lang: 'en' | 'he',
  renew = false
) {
  const tokens = dayTokens(date, lang);
  const replace = (s: string) =>
    s.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, key) =>
      Object.hasOwn(tokens, key) ? tokens[key] : whole
    );
  return parseTempoBlocks(body)
    .map((s) => {
      if (s.kind === 'markdown') return replace(s.source);
      if (s.kind === 'broken') return s.source;
      const b = s.block;
      if (b.type === 'template' || b.type === 'page-meta') return '';
      const title = replace(b.data.title);
      requireValid(title.length <= 500);
      return (
        fence({
          ...b,
          id: renew ? newBlockId() : b.id,
          data: { ...b.data, title },
        }) + '\n'
      );
    })
    .join('');
}
