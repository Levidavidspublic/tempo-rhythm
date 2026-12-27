import { TEXT_SIZE_STORAGE_KEY } from "./settings/textSize";
import {
  DYSLEXIA_STORAGE_KEY,
  MOTION_STORAGE_KEY,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./theme-script";

type Display = {
  largeText: boolean;
  readingMode: boolean;
  reducedMotion: boolean;
  theme: ThemePreference;
};
type Store = Pick<Storage, "getItem" | "setItem">;

function themeChoice(value: unknown) {
  return value === "light" || value === "dark" || value === "system";
}

export function readDisplay(store?: Store): Partial<Display> {
  const display: Partial<Display> = {};
  try {
    const source = store ?? window.localStorage;
    const size = source.getItem(TEXT_SIZE_STORAGE_KEY);
    if (size === "l" || size === "m" || size === "s") display.largeText = size === "l";
    const reading = source.getItem(DYSLEXIA_STORAGE_KEY);
    if (reading === "on" || reading === "off") display.readingMode = reading === "on";
    const motion = source.getItem(MOTION_STORAGE_KEY);
    if (motion === "on" || motion === "off") display.reducedMotion = motion === "on";
    const theme = source.getItem(THEME_STORAGE_KEY);
    if (themeChoice(theme)) display.theme = theme;
  } catch {
    // Storage can be unavailable even when reading the window property.
  }
  return display;
}

// Write only the changed preference. Never serialize the workspace or account.
export function saveDisplay(change: Partial<Display>, store?: Store) {
  try {
    const target = store ?? window.localStorage;
    if (typeof change.largeText === "boolean")
      target.setItem(TEXT_SIZE_STORAGE_KEY, change.largeText ? "l" : "m");
    if (typeof change.readingMode === "boolean")
      target.setItem(DYSLEXIA_STORAGE_KEY, change.readingMode ? "on" : "off");
    if (typeof change.reducedMotion === "boolean")
      target.setItem(MOTION_STORAGE_KEY, change.reducedMotion ? "on" : "off");
    if (themeChoice(change.theme)) target.setItem(THEME_STORAGE_KEY, change.theme);
  } catch {
    // The switches still work in memory.
  }
}

export function displayPreferences(device: Partial<Display>, account: Partial<Display> = {}): Display {
  return {
    largeText: device.largeText ?? account.largeText ?? false,
    readingMode: device.readingMode ?? account.readingMode ?? false,
    reducedMotion: device.reducedMotion ?? account.reducedMotion ?? false,
    theme: device.theme ?? account.theme ?? "system",
  };
}
