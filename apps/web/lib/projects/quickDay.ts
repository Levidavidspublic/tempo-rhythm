import { shift } from "../insforge/flow/dates";

// Only an unpicked day can turn a final word into a scheduling instruction.
// Shift the person's calendar date, even on days with 23 or 25 hours.
export function quickDay(input: string, today: string, picked?: string) {
  const title = input.trim();
  if (picked !== undefined) return { title, doOn: picked };
  const task = title.replace(/\s+tomorrow$/i, "");
  // Keep phrases like “for tomorrow” and “the day after tomorrow” intact.
  const connector = /\b(for|by|until|till|before|after|not|to|from|or|and|about|due|starting|of|than|since|through)$/i;
  if (task === title || connector.test(task) || /(?:^|\s)לקראת$|[&+/]$/.test(task)) {
    return { title, doOn: today };
  }
  return { title: task, doOn: shift(today, 1) };
}
