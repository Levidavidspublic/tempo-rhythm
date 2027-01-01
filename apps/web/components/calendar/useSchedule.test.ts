import { expect, test } from "bun:test";
import { confirmDraft } from "./useSchedule";

test("a detached calendar form clears only the schedule it submitted", async () => {
  const fields = { title: "Plan", date: "2027-01-02", time: "09:00", length: "30" };
  const sent = new FormData();
  for (const [key, value] of Object.entries(fields)) sent.set(key, value);
  const element = { isConnected: false } as HTMLFormElement;
  for (const edit of [{ date: "2027-01-03" }, { time: "10:00" }, { length: "45" }, {}]) {
    const row = { title: fields.title, body: "", inline: "id", base: { title: "", body: "" }, fields: { ...fields, ...edit } };
    const pages = new Map([["day", row]]);
    const result = confirmDraft({ pages, flush() {}, clear() {} }, "day", "id", element, sent, async () => {});
    if (Object.keys(edit).length) {
      await expect(result).rejects.toThrow("newer time");
      expect(pages.get("day")).toBe(row);
    } else {
      await result;
      expect(pages.size).toBe(0);
    }
  }
});
