import { expect, test } from "bun:test";
import {
  displayPreferences,
  readDisplay,
  saveDisplay,
} from "./device-display";
import { themeInitScript } from "./theme-script";

function fixture() {
  const values = new Map<string, string>();
  const store = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  return { values, store };
}

const on = { largeText: true, readingMode: true, reducedMotion: true, theme: "dark" } as const;
const off = { largeText: false, readingMode: false, reducedMotion: false, theme: "system" } as const;

test("the display store accepts only fixed choices, never the rest of the view", () => {
  const { values, store } = fixture();
  const view = { ...on, name: "Example", plainMode: true, drafts: ["draft"], tasks: ["task"] };
  saveDisplay(view, store);
  expect(Object.fromEntries(values)).toEqual({
    "tempo-theme": "dark", "tempo-dyslexia": "on", "tempo-text-size": "l", "tempo-reduced-motion": "on",
  });
  expect(readDisplay(store)).toEqual(on);
  values.clear();
  saveDisplay({ theme: "unknown", largeText: "false", reducedMotion: 1, readingMode: {} } as never, store);
  expect(values.size).toBe(0);
});

test("explicit off wins on a returning device, including system theme", () => {
  const { store } = fixture();
  expect(displayPreferences(readDisplay(store), on)).toEqual(on);
  saveDisplay(off, store);
  expect(readDisplay(store)).toEqual(off);
  expect(displayPreferences(readDisplay(store), on)).toEqual(off);
  saveDisplay({ largeText: true }, store);
  expect(displayPreferences(readDisplay(store), on)).toEqual({ ...off, largeText: true });
});

test("blocked storage and unknown values leave the account fallback available", () => {
  const blocked = () => { throw Error("unavailable"); };
  const store = { getItem: blocked, setItem: blocked };
  expect(() => saveDisplay(on, store)).not.toThrow();
  expect(displayPreferences(readDisplay(store), on)).toEqual(on);
  const local = fixture();
  local.values.set("tempo-theme", "other");
  local.values.set("tempo-reduced-motion", "other");
  expect(readDisplay(local.store)).toEqual({});
});

test("the first paint of the entry forms and waiting page follows the device", () => {
  const { store } = fixture();
  const paint = () => {
    const attrs = new Map<string, string>();
    const documentElement = { setAttribute: attrs.set.bind(attrs), removeAttribute: attrs.delete.bind(attrs) };
    new Function("document", "location", "localStorage", themeInitScript())({ documentElement }, { search: "" }, store);
    return Object.fromEntries(attrs);
  };
  saveDisplay(on, store);
  expect(paint()).toMatchObject({
    "data-theme": "dark", "data-dyslexia": "on", "data-text-size": "l", "data-still": "true",
  });
  saveDisplay(off, store);
  expect(paint()).toEqual({});
});

test("the pending sign-in screen uses the entry display styles", async () => {
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { PathnameContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime");
  const { BetaEntry } = await import("./insforge/beta-entry");
  const { default: SignIn } = await import("../app/sign-in/page");
  const page = renderToStaticMarkup(h(PathnameContext.Provider, { value: "/sign-in" },
    h(BetaEntry, { access: "pending", children: h(SignIn) })));
  expect(page).toContain("Waiting for approval");
  expect(page).toContain("Check approval");
  expect(page).toMatch(/class="tp-auth(?:\s|")/);
});

test("device preference failures are visible to callers", () => {
  const blocked = () => { throw Error("blocked"); };
  const store = { getItem: blocked, setItem: blocked };
  expect(readDisplay(store)).toMatchObject({ unavailable: true });
  expect(saveDisplay(on, store)).toBe(false);
});
