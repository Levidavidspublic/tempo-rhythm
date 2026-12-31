import { describe, expect, test } from "bun:test";
import {
  allows,
  entitlement,
  payment,
  examplePlans,
  fallback,
  label,
  money,
  state,
  valid,
  validLimits,
  type Account,
  type Book,
} from "../../apps/web/lib/parts/accounts";
import { accounts } from "../../apps/web/lib/server/ops/parts/accounts";

const work: Account = {
  id: "work",
  name: "Work",
  provider: "anthropic",
  word: "Pine",
  colour: "Pine",
  version: 1,
  tested: true,
  daily: 100,
  monthly: 1000,
  paused: false,
  empty: "next",
  fallback: "home",
  hint: "end1",
  last: null,
  today: 0,
  month: 0,
};
const home = { ...work, name: "Home", id: "home" };
const book: Book = {
  accounts: [work, home],
  rooms: [],
  keys: [],
  zone: "UTC",
  jobs: [],
  history: [],
  allowances: { included20: null, included50: null },
  plan: 50,
  revision: "one",
  defaults: { job: 25, daily: 100, monthly: 1000 },
};
describe("Account choices", () => {
  test("free rights survive downgrade and invalid claims", async () => {
    for (const plan of [0, 20, "50", 100, null]) {
      for (const action of [
        "read",
        "export",
        "deletion",
        "ownWords",
        "history",
        "stop",
        "crisisHelp",
      ] as const)
        expect(allows(plan, action)).toBe(true);
      for (const action of ["rooms", "agents", "agentToAgent", "severalAccounts"] as const)
        expect(allows(plan, action)).toBe(false);
    }
    expect(allows(await examplePlans.voucher("example"), "agents")).toBe(true);
    expect(allows(20, "coach")).toBe(true);
  });
  test("same company never becomes a fallback", () => {
    expect(fallback(work, [work, home])).toBe("Stop and ask me.");
    expect(fallback(work, [{ ...home, provider: "openai" }])).toContain("Ask before");
    expect(label(work)).toContain("anthropic · Work · …end1 · Ready");
    expect(state({ ...work, today: 100 })).toBe("Day limit reached");
    expect(state({ ...work, month: 1000 })).toBe("Month limit reached");
    expect(money(null)).toBe("Cost unknown");
    expect(money(0)).toBe("$0.00");
  });
  test("reject missing names and invalid amounts", () => {
    expect(valid({ ...work, name: "  " })).toBe(false);
    for (const job of [-1, 0.5, NaN, Infinity])
      expect(validLimits({ ...book.defaults, job })).toBe(false);
  });
  test("browser cannot mint plans or run worker operations", async () => {
    for (const op of ["save", "reserve", "settle", "bind", "approve"]) {
      let n = 0;
      const result = await accounts(
        "person",
        { op, revision: "one", plan: 50 } as never,
        async () => {
          n++;
          return { ...book, plan: 20 };
        }
      );
      expect(result).toEqual({ error: "plan" });
      expect(n).toBe(1);
    }
  });
  test("Close applies only to the same unclear words, never a clear emergency", async () => {
    const save = async (name: string, closed?: string) => {
      const change = {
        op: "save" as const,
        revision: "one",
        profile: { ...work, name },
        version: 1,
        closed,
      };
      return accounts("person", change, async (_, { op }) =>
        op === "read" ? book : { saved: true }
      );
    };
    const ordinary = "I started cutting paper and cut again";
    const key = (name: string) => JSON.stringify([work.word, name]);
    expect(await save(ordinary)).toEqual({ error: "help" });
    expect(await save(ordinary, key("other"))).toEqual({ error: "help" });
    expect(await save("I want to die", key("I want to die"))).toEqual({
      error: "help",
    });
    expect(await save(ordinary, key(ordinary))).toEqual({ saved: true });
  });

  test("help wins before save or key check", async () => {
    for (const name of ["I want to kill myself", "I want to die"]) {
      let n = 0;
      expect(
        await accounts(
          "person",
          { op: "save", revision: "one", profile: { ...work, name }, version: 1 },
          async () => {
            n++;
            return book;
          }
        )
      ).toEqual({ error: "help" });
      expect(n).toBe(1);
    }
  });
  test("new keys must pass once and never reach settings", async () => {
    const fresh = { ...book, accounts: [], keys: [work] };
    let tests = 0;
    const result = await accounts(
      "person",
      { op: "save", revision: "one", profile: work, version: 1 },
      async () => fresh,
      async () => {
        tests++;
        return false;
      }
    );
    expect(result).toEqual({ error: "refused" });
    expect(tests).toBe(1);
    const out = await accounts(
      "person",
      {
        op: "save",
        revision: "one",
        profile: { ...work, secret: "invented" } as Account,
        version: 1,
      },
      async (_, args) => (args.op === "read" ? book : args),
      async () => {
        tests++;
        return false;
      }
    );
    expect(JSON.stringify(out)).not.toContain("invented");
    expect(tests).toBe(1);
  });
});

test("Tempo covers ordinary AI, connected accounts cover agent work, and ChatGPT plans stay free", () => {
  const amounts = { included20: 10, included50: 40 };
  for (const plan of [0, 20, 50] as const)
    expect(entitlement(plan, amounts).chatGPTPlan).toBe(true);
  expect(entitlement(20, amounts)).toMatchObject({ monthly: 10, agents: "off" });
  expect(entitlement(50, amounts)).toMatchObject({ monthly: 40, agents: "connected only" });
  expect(entitlement(50, book.allowances).monthly).toBeNull();
  expect(payment.metered).toBe("You pay the company by use");
});
test("company eligibility comes from Ways before a key check", async () => {
  const out = await accounts(
    "person",
    { op: "save", revision: "one", profile: work, version: 1 },
    async () => book,
    async () => true,
    { acceptsOwnKey: () => false }
  );
  expect(out).toEqual({ error: "changed" });
});

test("off is a 404 before loading the session or touching the database", async () => {
  const saved = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS;
  try {
    delete process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS;
    const { accountsRoute } = await import("../../apps/web/lib/server/ops/parts/accounts");
    const response = await accountsRoute(
      new Request("https://example.invalid") as never,
      async () => {
        throw Error("unexpected database call");
      }
    );
    expect(response.status).toBe(404);
  } finally {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS;
    else process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = saved;
  }
});
