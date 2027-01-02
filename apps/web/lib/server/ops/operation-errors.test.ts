import { expect, spyOn, test } from "bun:test";
import { accounts } from "./accounts";
import { reviewedTools } from "./room-apps";

test("disabled services stay hidden and refuse changes", async () => {
  const provider = { env: {}, send: async () => new Response() };
  const db = async () => ({});
  expect(await accounts("u", { op: "list" }, db, provider)).toEqual({});
  await expect(accounts("u", { op: "removeServer" }, db, provider)).rejects.toThrow();
});

test("bad room tools produce a fixed diagnostic without revealing the setting", () => {
  const warning = spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(reviewedTools({})).toEqual([]);
    expect(warning).not.toHaveBeenCalled();
    for (const raw of ["{", "{}"]) expect(reviewedTools({ TEMPO_AGENT_TOOLS: raw })).toEqual([]);
    expect(warning.mock.calls).toEqual([["Invalid room tool configuration"], ["Invalid room tool configuration"]]);
  } finally {
    warning.mockRestore();
  }
});
