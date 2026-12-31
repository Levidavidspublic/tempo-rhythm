import { describe, expect, test } from "bun:test";
import { decideLink, parseHome } from "./address";

describe("address rules", () => {
  test("https home is accepted and a packed build needs the address", () => {
    const home = parseHome("https://tempo.example", false);
    expect(home.host).toBe("tempo.example");
    expect(home.protocol).toBe("https:");
    expect(() => parseHome("", false)).toThrow("Missing EXPO_PUBLIC_TEMPO_URL");
  });

  test("http is only a local development address", () => {
    expect(parseHome("http://10.0.2.2:3000", true).host).toBe("10.0.2.2:3000");
    expect(() => parseHome("http://tempo.example", true)).toThrow("https");
    expect(() => parseHome("http://10.0.2.2:3000", false)).toThrow("https");
  });

  test("only the exact host stays inside the app", () => {
    const home = parseHome("https://tempo.example", false);
    expect(decideLink("https://tempo.example/tasks", home, false)).toBe("inside");
    expect(decideLink("https://evil.tempo.example/tasks", home, false)).toBe("browser");
    expect(decideLink("https://other.example/", home, false)).toBe("browser");
    expect(decideLink("http://tempo.example/tasks", home, false)).toBe("browser");
    expect(decideLink("tel:101", home, false)).toBe("external");
    expect(decideLink("mailto:help@example.com", home, false)).toBe("external");
    expect(decideLink("javascript:alert(1)", home, false)).toBe("block");
  });
});
