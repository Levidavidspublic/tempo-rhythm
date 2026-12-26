import { expect, test } from "bun:test";
import { splitMemory } from "./coach-memory";

const facts = [{ id: "a", content: "I live in London." }, { id: "b", content: "I live in Paris." }];
const read = (remember: unknown[], memories = facts) => splitMemory(`Good to know.\n\`\`\`tempo-memory\n${JSON.stringify({ remember })}\n\`\`\``, memories, "I moved, London is over");

test("a correction to something that is known already asks to forget the wrong one", () => {
  expect(read([{ content: "I live in  paris.", replaces: "M1" }])).toEqual({ text: "Good to know.", items: [], forget: [facts[0]] });
});
test("a copy, a copy of itself and a real correction are as before", () => {
  expect(read([{ content: "I live in Paris." }])).toMatchObject({ items: [], forget: [] });
  expect(read([{ content: "I live in London.", replaces: "M1" }])).toMatchObject({ items: [], forget: [] });
  expect(read([{ content: "I live in Rome.", replaces: "M1" }])).toMatchObject({ items: [{ payload: { content: "I live in Rome.", replaces: "a" } }], forget: [] });
});
