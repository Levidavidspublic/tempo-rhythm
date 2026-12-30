import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
import { expect, spyOn, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { wholeSentences } from "../../apps/web/lib/ai/cut";
import { HELP_MARK, markOf } from "../../apps/web/lib/ai/dose-lines";
import { finishAnswer, EMPTY_CONTEXT } from "../../apps/web/lib/sources/search";
import * as chatOps from "../../apps/web/lib/server/ops/chat";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";

test("drafts use the owner's provider for the default model", async () => {
  const calls: string[] = [];
  const budget: unknown[] = [];
  const provider = spyOn(chatOps, "liveProvider").mockReturnValue({
    env: { TEMPO_DEFAULT_MODEL: "example" },
    sleep: async () => {},
    fetch: async () => { throw new Error("Unexpected provider"); },
    resolveUserEndpoint: async (owner, model) => {
      calls.push(owner, model);
      return {
        provider: "example", byok: true, baseUrl: "https://example.invalid", apiKey: "",
        send: async (url) => {
          calls.push(url);
          return Response.json({ choices: [{ message: { content: "Water the plants." } }] });
        },
      };
    },
  });
  try {
    const result = await pages({
      u: "owner", op: "draft", input: { ask: "Write a garden checklist" },
      db: async (name, args) => {
        if (name === "flow_pages") return { note: null };
        if (name === "ai_budget") {
          budget.push(args);
          return args.op === "reserve_own" ? { ok: true, hold: "draft" } : { ok: true };
        }
        return { proposals: (args.a as { items: unknown[] }).items };
      },
    });
    expect(budget).toMatchObject([
      { op: "reserve_own", a: { user_id: "owner", model: "example" } },
      { op: "record", a: { hold: "draft", byok: true, price_known: false, own_estimate_usd: null } },
    ]);
    expect(calls).toEqual(["owner", "example", "https://example.invalid/chat/completions"]);
    expect(result).toMatchObject({ proposal: { payload: { body: "Water the plants." } } });
  } finally {
    provider.mockRestore();
  }
});

test("complete lines, punctuation and nested quotations keep their meaning", () => {
  expect(wholeSentences("Keep this. More:\n# Heading\n- [ ]\n> 2.\n- \n")).toBe("Keep this.");
  expect(finishAnswer("Water   plants  .\nNext\t!", EMPTY_CONTEXT).text).toBe("Water plants.\nNext!");
  expect(markOf(JSON.stringify({ text: JSON.stringify({ answer: HELP_MARK }) }))).toBe(HELP_MARK);
});

// Measure each operation in a fresh Node process, excluding the build and startup.
async function bundle(file: string) {
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "../../apps/web/lib", file + ".ts")],
    target: "node", format: "cjs",
  });
  return build.outputs[0].text();
}

function measure(source: string, operation: string, limit: number) {
  const result = spawnSync("node", ["--input-type=commonjs"], {
    encoding: "utf8", timeout: 2500, killSignal: "SIGKILL",
    input: source + `
      (async (lib) => {
        const start = performance.now();
        ${operation}
        console.log(performance.now() - start);
      })(module.exports);
    `,
  });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  expect(Number.parseFloat(result.stdout)).toBeLessThan(limit);
}

const dose = await bundle("ai/dose");
for (const [i, unit] of [" - ", "- ", "a - ", "- a - "].entries()) {
  for (const name of ["itemsApart", "namesMedicine"]) {
    test(`${name} reads long lists, sample ${i + 1}`, () => {
      measure(dose, `lib.${name}(${JSON.stringify(unit)}.repeat(480000 / ${unit.length}));`, 200);
    });
  }
}
const capture = await bundle("ai/dose-sentences");
test("capture reads a list of empty items", () => {
  measure(capture, 'if (lib.medicineSentences("- ".repeat(10000)).length) throw Error();', 200);
});

const provider = await bundle("ai/provider");
for (const [i, unit] of ["\n- ", " ", '\\"', "a - "].entries()) {
  for (const reason of ["stop", "length"]) {
    test(`long provider replies, sample ${i + 1}, ${reason}`, () => {
      measure(provider, `
        const unit = ${JSON.stringify(unit)};
        const content = unit === " " ? unit.repeat(99999) + "a" : unit.repeat(Math.ceil(100000 / unit.length)).slice(0, 100000);
        const output = await lib.chat({userId:"owner", intensity:"fast", messages:[]}, {
          env: {TEMPO_DEFAULT_MODEL:"example"},
          resolveUserEndpoint: async () => ({provider:"example", byok:true, apiKey:"", baseUrl:"https://example.invalid"}),
          fetch: async () => Response.json({choices:[{message:{content},finish_reason:"${reason}"}]}),
        });
        if (!output.cut || output.text.length > 40000) throw Error("Expected a shortened answer");
      `, 300);
    });
  }
}
