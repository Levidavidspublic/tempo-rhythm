/**
 * Stands beside a field with a limit. The field itself never cuts a paste, so the help check reads every word.
 * Only sending waits.
 */
export function TooLong({ text, limit, id }: { text: string; limit: number; id?: string }) {
  if (text.length <= limit) return null;
  return <output id={id}><small>Too long to send. {limit} characters fit. Your words are still here.</small></output>;
}
