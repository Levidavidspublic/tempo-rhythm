// Made-up answers for AI_PROVIDER=fake. No model wrote them, so they say nothing about its quality.
import { FAKE_REPLIES } from "../../ai/fake-replies";

export const samplePath = {
  narrowed: null,
  goal: "I can bake a plain sourdough loaf that my friends finish",
  today: { text: "Mix 50 g flour and 50 g water in a clean jar. Put the lid on loosely and write today’s date on it.", minutes: 5 },
  practice: {
    text: "Feed the jar: keep 50 g, add 50 g flour and 50 g water, stir",
    minutes: 5,
    small: "Open the jar, look and smell. Write one word about it",
  },
  week: [
    { text: "Put a rubber band around the jar at the height of the mix. Check in the evening if it rose", minutes: 2 },
    { text: "Feed it at the same time as yesterday and draw the bubbles", minutes: 5 },
    { text: "Use the part you would throw away for two small pancakes", minutes: 15 },
    { text: "Drop a teaspoon of the mix in water. See if it floats", minutes: 3 },
  ],
  stages: [
    { title: "A lively starter", make: "A jar that doubles after feeding", moveOn: "It doubled within 8 hours, three days in a row", from: null },
    { title: "The first flat loaf", make: "One simple loaf in any pot or tin you have", moveOn: "You baked it through and ate a slice", from: null },
    { title: "The same loaf again", make: "Three loaves with the same recipe and one change each", moveOn: "You can say what the one change did", from: null },
    { title: "A loaf for others", make: "A loaf you give to somebody", moveOn: "Two people ate it and asked for more", from: null },
  ],
  later: ["A Dutch oven: a lidded pot or a tin works", "Special flour: plain bread flour is enough for the first month"],
  buy: [{ item: "Kitchen scale", first: "Borrow one from a neighbour for the first two weeks" }],
};
export const sampleWeek = {
  week: [
    { text: "Feed the jar in the morning and bake nothing today", minutes: 5 },
    { text: "Read one loaf recipe from start to end and mark the waiting times", minutes: 10 },
    { text: "Mix flour and water for the loaf and let it rest in a bowl", minutes: 10 },
  ],
};
Object.assign(FAKE_REPLIES, {
  "tool:hobby-path": JSON.stringify(samplePath),
  "tool:hobby-week": JSON.stringify(sampleWeek),
});
