import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
import { expect, spyOn, test } from "bun:test";
import * as fake from "../../apps/web/lib/ai/fake-provider";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";

const noteId = "11111111-1111-4111-8111-111111111111";
const ask = "Summarize the garden log";
const draft = (body: string) => pages({
  u: "owner", op: "draft", input: { noteId, ask },
  db: async (name, args) => {
    if (name === "flow_pages") return { note: { id: noteId, title: "Garden", body } };
    if (name === "ai_budget") return {};
    return { proposals: (args.a as { items: unknown[] }).items };
  },
});

const table = (separator: string) => ['"A"', '"B"', '"C"', '"D"', '"E"'].join(separator) + "\n";
const samples = {
  CSV: table(",").repeat(10_000),
  TSV: table("\t").repeat(10_000),
  JSON: JSON.stringify(Array.from({ length: 19_999 }, () => ["A", "B"])).padEnd(200_000),
};

for (const [format, body] of Object.entries(samples)) {
  test("a full " + format + " page reaches the draft provider intact", async () => {
    expect(body.length).toBe(200_000);
    const model = spyOn(fake, "fakeChat");
    try {
      await draft(body);
      expect(model).toHaveBeenCalledTimes(1);
      const message = model.mock.calls[0][0].messages.find(m => m.role === "user");
      const received = JSON.parse(message!.content);
      expect(received.ask).toBe(ask);
      expect(received.page.length).toBe(body.length);
      expect(received.page === body).toBe(true);
    } finally {
      model.mockRestore();
    }
  });
}

test("a draft stays local for a late medicine or help sentence", async () => {
  const model = spyOn(fake, "fakeChat");
  try {
    for (const ending of ["I need my medication.", "I took too many pills."]) {
      const result = await draft(samples.CSV.slice(0, -ending.length) + ending);
      expect(result.proposal).toMatchObject({ status: "rejected" });
    }
    await expect(draft(samples.TSV + " ")).rejects.toMatchObject({ code: "validation" });
    expect(model).not.toHaveBeenCalled();
  } finally {
    model.mockRestore();
  }
});

test("a partial new page never becomes a proposal", async () => {
  const answer = fake.fakeChat({ userId: "owner", intensity: "think", messages: [{ role: "user", content: ask }] });
  const model = spyOn(fake, "fakeChat").mockReturnValue({ ...answer, text: "First paragraph", cut: true });
  try {
    await expect(pages({
      u: "owner", op: "draft", input: { ask },
      db: async name => name === "flow_pages" ? { note: null } : { proposals: [{ title: "Partial" }] },
    })).rejects.toMatchObject({ code: "unavailable" });
    expect(model).toHaveBeenCalledTimes(1);
  } finally {
    model.mockRestore();
  }
});
