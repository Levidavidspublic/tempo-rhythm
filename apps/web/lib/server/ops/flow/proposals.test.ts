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
