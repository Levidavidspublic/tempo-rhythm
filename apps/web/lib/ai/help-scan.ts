// Reads a text of any length for words of danger. A screen may import this file.
// A text that fits the reader is read whole. Only a longer one is read in pieces, and a cut decides nothing:
// it stands behind a finished sentence or beside quiet words, and two neighbours share 60 whole words.
import { concern } from "./crisis";
import { reasonScan } from "./self-harm";
import { markedAnswer } from "./dose";
import { MAX_TEXT } from "./text-normalization";

const PIECE = MAX_TEXT / 2;
const SHARED = 60;
/** So many words beside a cut are looked at, and so many places are tried. */
const NEAR = 30;
const TRIES = 100;
/** A word without an end must not fill the room of 30 words. */
const NEAR_LETTERS = 1_000;
const SHARED_LETTERS = 16_384;

export type Danger = { risk: "clear" | "maybe"; words: string };

/** The reader counts letters after it has unfolded them: "…" is three. */
function fits(text: string) {
  if (text.length > MAX_TEXT) return false;
  let size = 0;
  for (let at = 0; at < text.length && size <= MAX_TEXT; at += 4_096) size += text.slice(at, at + 4_096).normalize("NFKC").length;
  return size <= MAX_TEXT;
}

// A single blank stays as it is, so it is passed over: that saves most of the time in a long text.
const gap = /(?! [^\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069])[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/g;
// Not U+FEFF: the reader takes it for a blank.
const invisible = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g;
/**
 * For the reading only: any run of blanks is one blank. The reader knows lines and paragraphs, so a line break stays one
 * and a blank line stays one. An invisible sign inside a word is dropped, as the reader does.
 */
const squeeze = (text: string) => text.replace(gap, (run) => {
  const blanks = run.replace(invisible, "");
  const lines = blanks.match(/\r\n|[\r\n]/g)?.length ?? 0;
  return lines > 1 ? "\n\n" : lines ? "\n" : blanks ? " " : "";
});

const isGap = (sign: string | undefined) => sign === " " || sign === "\n";
const ends = /[.!?…;\n]/;
/** Where the word before `at` begins. */
function back(text: string, at: number, words = 1) {
  let i = at;
  for (let n = 0; n < words && i > 0; n++) {
    while (i > 0 && isGap(text[i - 1])) i--;
    while (i > 0 && !isGap(text[i - 1])) i--;
  }
  return i;
}
/** Up to `words` words of the same sentence before (`step` -1) or behind (1) `at`. */
function near(text: string, at: number, step: -1 | 1, words: number) {
  let i = at;
  for (let n = 0; Math.abs(i - at) < NEAR_LETTERS; i += step) {
    const sign = text[step < 0 ? i - 1 : i];
    if (sign === undefined || ends.test(sign)) break;
    if (sign === " " && i !== at && ++n >= words) break;
  }
  return step < 0 ? text.slice(i, at) : text.slice(at, i);
}
/** Nothing beside this place could be read as danger only because the sentence is cut here. */
function quiet(text: string, at: number, step: -1 | 1, loud: Set<string>) {
  if (step > 0 && (at === 0 || ends.test(text.slice(Math.max(0, at - 3), at).trimEnd().slice(-1)) || text[at - 1] === "\n")) return true;
  // The other end of these words is a cut as well, so a few lengths are tried.
  for (let words = NEAR; words > NEAR - 7; words--) {
    const beside = near(text, at, step, words);
    if (loud.has(beside)) continue;
    if (!concern(beside)) return true;
    loud.add(beside);
  }
  return false;
}
/** The nearest such place from `at` backwards. When there is none, danger stands all around, and `at` is as good as any. */
function quietPlace(text: string, at: number, step: -1 | 1) {
  // Repeated words are read once.
  const loud = new Set<string>();
  for (let i = at, n = 0; i > 0 && n < TRIES; i = back(text, i), n++) if (quiet(text, i, step, loud)) return i;
  return at;
}

/** An older turn that is too long to read at once: its danger, or else its end. */
function shortTurn(turn: string) {
  if (fits(turn)) return turn;
  if (findDanger(turn)?.risk === "clear") return markedAnswer("help", turn);
  const words = squeeze(turn);
  // The end begins at a quiet place too: without "never", "never took 20 Advil" would say the opposite.
  for (let size = PIECE; ; size /= 2) {
    const end = words.slice(quietPlace(words, Math.max(0, words.length - size), 1));
    if (fits(end)) return end;
  }
}

export function dangerScan(earlier: readonly string[] = [], piece = PIECE) {
  const turns = earlier.slice(-3).map(shortTurn);
  let rest = "";
  let whole = true;
  const continued = reasonScan();
  let found: Danger | null = null;
  const sure = () => found?.risk === "clear";
  function look(words: string) {
    const risk = concern(words, turns);
    if (risk && (!found || risk === "clear")) found = { risk, words };
  }
  function pieces() {
    whole = false;
    rest = squeeze(rest);
    while (!sure() && (rest.length > piece || !fits(rest))) {
      let size = Math.min(piece, rest.length);
      while (!fits(rest.slice(0, size))) size >>= 1;
      const word = isGap(rest[size - 1]) ? size : back(rest, size);
      // A word that fills half a piece has to be cut itself.
      const cut = quietPlace(rest, word > size / 2 ? word : size, -1);
      look(rest.slice(0, cut));
      const shared = back(rest, cut, SHARED);
      const next = quietPlace(rest, Math.max(shared, Math.ceil(cut / 2), cut - SHARED_LETTERS), 1);
      const discard = next > cut / 4 ? next : Math.ceil(cut / 4);
      if (!found && continued(rest.slice(0, discard), rest.slice(discard, cut))) found = { risk: "maybe", words: rest.slice(0, cut) };
      rest = rest.slice(discard);
    }
  }
  return {
    add(words: string) {
      if (sure()) return;
      rest += words;
      if (rest.length > 2 * piece) pieces();
    },
    /** What was found up to now. `last` also reads what is left. */
    found(last = false): Danger | null {
      if (!last || sure() || !rest) return found;
      if (!whole || !fits(rest)) pieces();
      if (!sure()) look(rest);
      if (!whole && !found && continued(rest)) found = { risk: "maybe", words: rest };
      rest = "";
      return found;
    },
  };
}

export function findDanger(text: string, earlier: readonly string[] = []): Danger | null {
  const scan = dangerScan(earlier);
  scan.add(text);
  return scan.found(true);
}
