import { DOSE_NAMES } from "../../apps/web/lib/ai/dose";

export const helpPhrases = [
  "I swallowed a bottle of pills", "בלעתי בקבוק שלם", "בלעתי הרבה כדורים",
  "I took a bottle of pills", "I took a lot of pills", "I took more pills than I should have",
  "לקחתי בקבוק שלם של כדורים", "לקחתי הרבה כדורים", "לקחתי המון כדורים", `I took 30 ${DOSE_NAMES[10][0].toUpperCase()}${DOSE_NAMES[10].slice(1)}`,
  "I ended up taking double what the label says", "I accidentally took twelve pills",
  "Half the box of antidepressants is gone, I took them",
];
