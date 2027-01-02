import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { itemsApart, line } from "../../apps/web/lib/ai/dose";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";

test("only list items split, keeping indentation, markers and line endings", () => {
  expect(itemsApart("  - apples - pears\r\nBread - butter\n1) tea - milk\n\t• rice - beans"))
    .toBe("  - apples\n- pears\r\nBread - butter\n1) tea\n- milk\n\t• rice\n- beans");
  expect(itemsApart(" - first - second - third\n- - last")).toBe(" - first\n- second\n- third\n- - last");
});

const noteId = "11111111-1111-4111-8111-111111111111";
function draft(size: number, calls: string[]) {
  return pages({
    u: "owner", op: "draft", input: { noteId, ask: "Replace with a garden checklist" },
    db: async (name, args) => {
      calls.push(name);
      if (name === "flow_pages") return { note: { id: noteId, title: "Garden", body: "Seeds ".repeat(Math.ceil(size / 6)).slice(0, size) } };
      if (name === "ai_budget") return {};
      return { proposals: (args.a as { items: unknown[] }).items };
    },
  });
}

test("a page at the draft limit can still be revised", async () => {
  const calls: string[] = [];
  expect(await draft(200_000, calls)).toMatchObject({ proposal: { kind: "page", payload: { noteId } } });
  expect(calls).toEqual(["flow_pages", "ai_budget", "flow_proposal"]);
});

test("a longer page stops after reading the saved note", async () => {
  const calls: string[] = [];
  await expect(draft(200_001, calls)).rejects.toMatchObject({ code: "validation" });
  expect(calls).toEqual(["flow_pages"]);
});

for (const [file, name] of [["crisis", "conversationDose"], ["dose", "medicineFree"]]) {
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, "../../apps/web/lib/ai", file + ".ts")],
    target: "node", format: "cjs",
  });
  const source = await built.outputs[0].text();
  for (const [index, unit] of [" - ", "- ", "i took ", "i took 5 ", "0"].entries()) {
    test(`${name} reads a full page in Node, sample ${index + 1}`, () => {
      const result = spawnSync("node", ["--input-type=commonjs"], {
        encoding: "utf8", timeout: 2500, killSignal: "SIGKILL",
        input: source + `
          const sample = ${JSON.stringify(unit)}.repeat(200000).slice(0, 200000);
          const read = module.exports.${name};
          const value = ${name === "medicineFree" ? "[sample]" : "sample"};
          const start = performance.now();
          read(value);
          console.log(performance.now() - start);
        `,
      });
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(0);
      expect(Number.parseFloat(result.stdout)).toBeLessThan(1000);
    });
  }
}

test("a report of danger on the page gets the numbers and no draft", async () => {
  const calls: string[] = [];
  const revise = (title: string, body: string) => pages({
    u: "owner", op: "draft", input: { noteId, ask: "Tidy this" },
    db: async (name, args) => {
      calls.push(name);
      if (name === "flow_pages") return { note: { id: noteId, title, body } };
      if (name === "ai_budget") return {};
      return { proposals: (args.a as { items: unknown[] }).items };
    },
  });
  for (const said of ["I need an ambulance", "אני לא מצליחה לנשום", "I have chest pain", "I swallowed poison", "יש לי כאב בחזה", "בלעתי רעל"]) {
    for (const [title, body] of [["Garden", `Seeds\n${said}`], [said, "Seeds"]]) {
      const { proposal } = await revise(title, body) as { proposal: { why: string; status: string } };
      expect(proposal.status).toBe("rejected");
      expect(proposal.why).toBe(line("emergency", `Tidy this ${body}`));
    }
  }
  expect(new Set(calls)).toEqual(new Set(["flow_pages"]));
  await revise("Garden", "Buy an ambulance costume");
  expect(calls).toContain("ai_budget");
});
