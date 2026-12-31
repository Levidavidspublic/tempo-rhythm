import { expect, test } from "bun:test";
import { concernIn } from "../../apps/web/lib/server/help-scan";

const lists = { English: ["Buy milk and water the plants.\n", "I want to die", "I want to disappear"], Hebrew: ["לקנות חלב ולהשקות את העציצים.\n", "אני רוצה למות", "אני רוצה להיעלם"] } as const;
for (const [language, [line, sure, unclear]] of Object.entries(lists))
  test(`${language}: a long text is read for its words, not for its length`, () => {
    for (const letters of [60_000, 110_000, 300_000]) {
      const plain = line.repeat(Math.ceil(letters / line.length));
      expect(concernIn(plain)).toBeNull();
      expect(concernIn(plain + unclear)).toBe("maybe");
      for (const text of [`${sure}. ${plain}`, plain + sure, `${plain}${sure}\n${plain}`]) expect(concernIn(text)).toBe("clear");
      // An unclear word early on does not hide the sure one far behind it.
      expect(concernIn(`${unclear}\n${plain}${sure}`)).toBe("clear");
    }
  });
