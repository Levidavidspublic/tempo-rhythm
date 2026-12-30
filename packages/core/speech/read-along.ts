// Follow the words while an answer is read aloud: which part to mark, and where it sits in the text.
import { sentencesOf } from "./sentences";

export const splitMarked = sentencesOf;

export function partToMark(parts: string[], index: number, playing: boolean): number {
  return playing && Number.isInteger(index) && index >= 0 && index < parts.length ? index : -1;
}

// Map the voice's single spaces back to the original whitespace, including hard cuts.
export function markedRanges(text: string, parts: string[]) {
  let end = 0;
  return parts.map((part) => {
    while (/\s/.test(text.charAt(end))) end++;
    const start = end;
    for (let i = 0; i < part.length; i++) {
      end++;
      if (part[i] === " ") while (/\s/.test(text.charAt(end))) end++;
    }
    return { start, end };
  });
}
