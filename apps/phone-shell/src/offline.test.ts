import { describe, expect, test } from "bun:test";
import { HELP_LINES, LOADING_BODY, LOADING_TITLE, OFFLINE_BODY, OFFLINE_TITLE } from "./offline";

describe("offline and loading", () => {
  test("the offline screen keeps both help lines whole and opens the dialer", () => {
    expect(OFFLINE_TITLE).toBe("Tempo cannot be reached");
    expect(OFFLINE_BODY).toContain("Words already typed stay on the page.");
    expect(HELP_LINES).toEqual([
      { label: "101", href: "tel:101" },
      { label: "1201", href: "tel:1201" },
    ]);
  });

  test("the start screen is calm while the page loads", () => {
    expect(LOADING_TITLE).toBe("Tempo");
    expect(LOADING_BODY).toBe("Opening your day.");
  });
});
