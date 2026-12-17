/** Starter text stays in English. Preserve any edits, including whitespace and multilingual text. */

type StarterKind = "daily" | "weekly";

/** Starter text stays in English. Preserve any edits, including whitespace and multilingual text. */
const EMPTY_TASK = "- [ ] ";

/** Starter text stays in English. Preserve any edits, including whitespace and multilingual text. */
export const STARTER_BODIES_EN: Readonly<Record<StarterKind, string>> = {
  daily: `# Today

## Intention
One line for what would make today feel complete.

## Schedule
- [ ] Morning
- [ ] Midday
- [ ] Afternoon

## Notes
`,
  weekly: `# This week

## Focus
Three outcomes that matter this week.

${EMPTY_TASK}
${EMPTY_TASK}
${EMPTY_TASK}

## Days
### Monday
### Tuesday
### Wednesday
### Thursday
### Friday
### Saturday
### Sunday

## Carry forward
What stays open for next week.
`,
};
