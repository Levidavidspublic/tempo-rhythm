// UTF-16 units. Leave room for a full page, title, prompt and formatting.
export const MAX_TEXT = 262_144;
const SECTION = 4096;
class TextLimit extends Error {}

export function checkSize(text: string, limit = MAX_TEXT) {
  if (text.length > limit) throw new TextLimit();
}

// Keep the caller's local help decision separate from the text itself.
export function onTextLimit<T, F>(read: () => T, fallback: F): T | F {
  try {
    return read();
  } catch (error) {
    if (error instanceof TextLimit) return fallback;
    throw error;
  }
}

// Include the halfwidth voiced signs that become marks during composition.
// Start the count only at a run's first code point. A shorter run is
// examined once, and the 31st sign ends the check immediately.
const longRun = /(?<![\p{M}\uff9e\uff9f])[\p{M}\uff9e\uff9f]{31}/u;
export function normalizeText(text: string, limit = MAX_TEXT, form: "NFKC" | "NFC" = "NFKC"): string {
  checkSize(text, limit);
  if (!/[\u0080-\u05cf\u05eb-\uffff]/.test(text)) return text;
  if (longRun.test(text)) throw new TextLimit();

  // Bound expansion before joining sections. Never split a surrogate pair.
  // Recompose across seams only after checking the combined size and runs.
  const parts: string[] = [];
  let length = 0;
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + SECTION, text.length);
    if (end < text.length && /[\ud800-\udbff]/.test(text[end - 1])) end--;
    const part = text.slice(start, end).normalize(form);
    length += part.length;
    if (length > limit) throw new TextLimit();
    parts.push(part);
    start = end;
  }
  const combined = parts.join("");
  if (combined !== text && longRun.test(combined)) throw new TextLimit();
  if (parts.length === 1) return combined;
  const result = combined.normalize(form);
  checkSize(result, limit);
  if (result !== combined && longRun.test(result)) throw new TextLimit();
  return result;
}

// Charge the larger representation. Composition cannot buy extra turns,
// and compatibility expansion cannot exceed the remaining allowance.
export function textAllowance(limit = MAX_TEXT) {
  let remaining = limit;
  return (value: string) => {
    const normalized = normalizeText(value, remaining);
    remaining -= Math.max(value.length, normalized.length);
  };
}
