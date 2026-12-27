/**
 * Tempo Flow — TypeScript mirror of design tokens.
 *
 * @source apps/web/app/globals.css
 *
 * Used by:
 *   - Mobile (`apps/mobile`) where CSS custom properties are not available.
 *   - Any JS that needs raw hex values (charts, SVG gradients, theme previews).
 *
 * Web (`apps/web`) reads tokens via CSS custom properties from `globals.css`;
 * do NOT import this file just to style a web component.
 */

export const tempoColors = {
  // Core palette
  ink: "#10234C",
  cream: "#FFFFFF",
  creamRaised: "#F5F9FF",
  creamDeep: "#EAF3FF",
  tempoOrange: "#1646A1",
  softOrange: "#183B86",
  dustGrey: "#334D73",
  dustGreySoft: "#41597B",
  line: "#C8DBF1",
  lineSoft: "#C8DBF1",
  // Status
  moss: "#005379",
  brick: "#98213E",
  amber: "#333C87",
  slateBlue: "#174C8D",
} as const;

export const tempoColorsDark = {
  ink: "#09132A",
  cream: "#F1F7FF",
  surfaceCard: "#172B4C",
  surfaceSunken: "#071127",
  fg: "#F1F7FF",
  fgMuted: "#C5DCF9",
  fgSubtle: "#B6CFF1",
  border: "#344F75",
  borderSoft: "#344F75",
  ring: "#9BC8FF",
} as const;

/**
 * Tempo Flow v3 palette (docs/design/v3/tokens.css `--tp-*`), for surfaces without CSS custom
 * properties (mobile). Light is the default; dark mirrors `[data-theme="dark"]`. Values are the
 * same as the web's, so both apps read the same.
 */
export const tempoV3Colors = {
  ground: "#FFFFFF",
  paper: "#F5F9FF",
  sunken: "#EAF3FF",
  hover: "#DCEBFF",
  ink: "#10234C",
  inkMuted: "#334D73",
  inkSubtle: "#41597B",
  line: "#C8DBF1",
  lineStrong: "#99B8DC",
  lineControl: "#577397",
  accent: "#1646A1",
  onAccent: "#FFFFFF",
  accentWash: "#DEEEFF",
  done: "#005379",
  doneWash: "#DDF4FF",
  info: "#174C8D",
  infoWash: "#E3F1FF",
  caution: "#333C87",
  cautionWash: "#EAEFFF",
  danger: "#98213E",
  dangerWash: "#FFEDF2",
  glassSolid: "#F5F9FF",
} as const;

export const tempoV3ColorsDark = {
  ground: "#09132A",
  paper: "#101F3B",
  sunken: "#071127",
  hover: "#1A3359",
  ink: "#F1F7FF",
  inkMuted: "#C5DCF9",
  inkSubtle: "#B6CFF1",
  line: "#344F75",
  lineStrong: "#59789F",
  lineControl: "#90AFDA",
  accent: "#9BC8FF",
  onAccent: "#081832",
  accentWash: "#173358",
  done: "#8EDBFF",
  doneWash: "#0B324A",
  info: "#A6D4FF",
  infoWash: "#132D50",
  caution: "#C0C7FF",
  cautionWash: "#252F54",
  danger: "#FFABBC",
  dangerWash: "#3B2038",
  glassSolid: "#101F3B",
} as const satisfies Record<keyof typeof tempoV3Colors, string>;

export const tempoFonts = {
  serif: "Newsreader",
  sans: "Inter",
  mono: "IBM Plex Mono",
  dyslexia: "OpenDyslexic",
} as const;

export const tempoRadii = {
  sm: 4,
  base: 8,
  md: 10,
  lg: 12,
  xl: 16,
  "2xl": 24,
  pill: 9999,
} as const;

export const tempoSpacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
  20: 80,
  24: 96,
} as const;

export const tempoMotion = {
  ease: "cubic-bezier(0.4, 0, 0.2, 1)",
  snap: 120,
  default: 220,
  hero: 420,
} as const;

export type TempoColorToken = keyof typeof tempoColors;

export {
  accessibleReadingStorageKey,
  accessibleReadingTokens,
  type AccessibleReadingTokens,
} from "./tokens.accessible";

