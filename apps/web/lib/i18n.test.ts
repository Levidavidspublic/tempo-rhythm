import { describe, expect, test } from "bun:test";
import { dirFor, isLang, MESSAGES, resolveLang, translate } from "./i18n";

describe("resolveLang", () => {
  test("URL and stored choices cannot override English", () => {
    expect(resolveLang("he", "en")).toBe("en");
    expect(resolveLang(null, "he")).toBe("en");
    expect(resolveLang(undefined, null)).toBe("en");
  });
  test("unknown values are ignored", () => {
    expect(resolveLang("fr", "de")).toBe("en");
    expect(isLang("ar")).toBe(false);
  });
});

describe("direction", () => {
  test("legacy language values always give left-to-right", () => {
    expect(dirFor("he")).toBe("ltr");
    expect(dirFor("en")).toBe("ltr");
  });
});

describe("messages", () => {
  test("legacy language values resolve to English copy", () => {
    for (const key of Object.keys(MESSAGES.en) as (keyof typeof MESSAGES.en)[]) {
      expect(translate("he", key)).toBe(MESSAGES.en[key]);
    }
  });
  test("copy never uses shaming words (HARD_RULES §1)", () => {
    const all = [...Object.values(MESSAGES.en)].join(" ").toLowerCase();
    for (const word of ["failed", "overdue", "streak lost", "must"]) {
      expect(all.includes(word)).toBe(false);
    }
  });
  test("translate returns the language's string", () => {
    expect(translate("he", "nav.today")).toBe("Today");
    expect(translate("en", "nav.today")).toBe("Today");
  });
});
