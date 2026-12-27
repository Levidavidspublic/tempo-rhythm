import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import * as fake from "../../apps/web/lib/ai/fake-provider";
import { firstWordsStore } from "../../apps/web/lib/server/first-words";
import { VERSION } from "../../apps/web/lib/first-words";

export const current = (owner: string) => ({ owner, version: VERSION, accepted: 123456789 });

// Each suite owns its synthetic accounts. Restore the database adapter after that file.
export function acknowledgedAccounts() {
  let restore: () => void;
  beforeAll(() => {
    const prior = firstWordsStore.read;
    firstWordsStore.read = async (u) => current(u);
    restore = () => { firstWordsStore.read = prior; };
  });
  afterAll(() => restore());
}

export const owner = "10000000-0000-4000-8000-000000000001";
export const receipts = {
  missing: async () => ({}),
  other: async () => current("20000000-0000-4000-8000-000000000002"),
  old: async () => ({ ...current(owner), version: "old" }),
  unavailable: async () => { throw Error("offline"); },
  current: async () => current(owner),
};

export function counts(road: string, run: () => Promise<unknown>, voice?: () => number) {
  for (const [state, read] of Object.entries(receipts)) {
    test(`first words / ${road} / ${state}`, async () => {
      const prior = firstWordsStore.read;
      const model = spyOn(fake, "fakeChat");
      const checked: string[] = [];
      firstWordsStore.read = async (id) => {
        checked.push(id);
        return read();
      };
      try {
        // Some handlers refuse, others preserve a local result. Count at the actual send.
        await run().catch(() => undefined);
        expect(checked.length).toBeGreaterThan(0);
        expect([...new Set(checked)]).toEqual([owner]);
        const sent = voice ? voice() : model.mock.calls.length;
        if (state === "current" && road === "import into day plan")
          expect(JSON.stringify(model.mock.calls)).toContain("garden = balcony");
        if (state === "current") expect(sent).toBeGreaterThan(0);
        else expect(sent).toBe(0);
        console.log(road, state, sent);
      } finally {
        firstWordsStore.read = prior;
        model.mockRestore();
      }
    });
  }
}
