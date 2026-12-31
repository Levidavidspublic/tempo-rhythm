import { describe, expect, test } from "bun:test";
import { clearHeldShare, holdShare, offerShare, shareReady } from "./share-hold";

describe("share hold", () => {
  test("text shared while signed out waits for sign-in, then opens capture", () => {
    const held = holdShare("Buy milk");
    expect(offerShare(held, "https://tempo.example/sign-in")).toEqual(held);
    expect(shareReady(held, "https://tempo.example/sign-in")).toBeNull();
    const offered = offerShare(held, "https://tempo.example/today");
    expect(offered).toEqual({ fill: "Buy milk", offered: true });
    expect(shareReady(offered, "https://tempo.example/brain-dump")).toBe("Buy milk");
  });

  test("sign-out drops the share so the next person does not see it", () => {
    const offered = offerShare(holdShare("Buy milk"), "https://tempo.example/today");
    expect(shareReady(offered, "https://tempo.example/brain-dump")).toBe("Buy milk");
    expect(clearHeldShare()).toBeNull();
    expect(shareReady(clearHeldShare(), "https://tempo.example/brain-dump")).toBeNull();
    expect(offerShare(clearHeldShare(), "https://tempo.example/today")).toBeNull();
  });
});
