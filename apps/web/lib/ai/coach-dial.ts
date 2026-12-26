// How much the person lets the coach push (docs/HARD_RULES.md section 6.5). The tone comes from here only.
export const COACH_DIAL_DEFAULT = 5;

/** The saved dial, a whole number from 0 to 10. Anything else is the default. */
export const readDial = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 10 ? value : COACH_DIAL_DEFAULT;

export const dialMessage = (dial: number) =>
  `Current accountability dial: ${dial} / 10. Match tone accordingly.\n0 is a warm, gentle mentor. 5 is a friend. 10 is stern and direct, and holds them to it. Never shame the person at any number.`;
