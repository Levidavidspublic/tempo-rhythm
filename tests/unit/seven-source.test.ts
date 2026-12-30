import { expect, test } from "bun:test";
import { fakeCitedReply } from "../../apps/web/lib/ai/fake-replies";

test("the guide is identified even without a single user note", () => {
  const answer = fakeCitedReply([{role:"system", content:'<<<SOURCES\n[S1] Tempo guide "Planning": Start small\nSOURCES>>>'}]);
  expect(answer).toContain("Tempo guide");
  expect(answer).toContain("[S1]");
  expect(answer).not.toContain("your notes");
});
