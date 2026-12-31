import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const serviceAddresses = require("../service-addresses.js") as () => { EXPO_PUBLIC_TEMPO_URL: string };

describe("packed address", () => {
  test("packing stops when the Tempo address is missing", () => {
    const previous = process.env.EXPO_PUBLIC_TEMPO_URL;
    delete process.env.EXPO_PUBLIC_TEMPO_URL;
    expect(() => serviceAddresses()).toThrow("Missing EXPO_PUBLIC_TEMPO_URL");
    process.env.EXPO_PUBLIC_TEMPO_URL = "https://tempo.example";
    expect(serviceAddresses().EXPO_PUBLIC_TEMPO_URL).toBe("https://tempo.example");
    if (previous === undefined) delete process.env.EXPO_PUBLIC_TEMPO_URL;
    else process.env.EXPO_PUBLIC_TEMPO_URL = previous;
  });
});
