import { expect, test } from "bun:test";
import { refusedMedicine } from "./proposals";

const card = { id: "00000000-0000-4000-8000-000000000001", kind: "block", title: "Take my medication", status: "pending", from: { area: "coach", id: "today:1" } };

test("a full window cannot clear an unseen proposal for acceptance", async () => {
  const proposals = Array(200).fill({ ...card, id: "other" });
  await expect(refusedMedicine(async () => ({ proposals }), "owner", card.id)).rejects.toMatchObject({ code: "unavailable" });
});

test("failed medicine card rejection cannot report success", async () => {
  await expect(refusedMedicine(async (_, args) => args.op === "list" ? { proposals: [card] } : { error: "unavailable" }, "owner", card.id))
    .rejects.toMatchObject({ code: "unavailable" });
});

test("the owner lookup catches medicine beyond a full page", async () => {
  const calls: unknown[] = [];
  const result = await refusedMedicine(async (name, args) => {
    calls.push([name, args.u, args.op]);
    if (args.op === "list") return { proposals: Array(200).fill({ ...card, id: "other" }) };
    return { proposal: card };
  }, "owner", card.id);
  expect(result?.proposal.status).toBe("rejected");
  expect(calls.slice(1)).toEqual([["pending_coach_card", "owner", "get"], ["flow_proposal", "owner", "reject"]]);
});
