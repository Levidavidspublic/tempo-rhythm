import { expect, test } from "bun:test";
import { assign, enabled, fromMessage, history, sourceOf } from "./give";

test("only 1 opens the part", () => {
  expect(["", "0", "true", "1 ", "1"].map(enabled)).toEqual([false, false, false, false, true]);
});

test("only the title is handed over and older replies stay with this task", () => {
  const first = assign("Plan lunch", "Private notes", "Pip");
  expect(first).toStartWith("Private notes");
  const second = assign("Plan lunch", first, "Kit");
  const turns = history(second);
  expect(turns.map(t => t.name)).toEqual(["Kit", "Pip"]);
  expect(turns[0].title).toBe("Plan lunch");
  expect(turns[0].answer).not.toContain("Private notes");
  expect(history(assign("Plan lunch", second, "Me"))[0].name).toBe("Me");
});

test("booking and outside actions are refused", () => {
  for (const title of ["Book the dentist", "Pay Sam", "Publish this", "Send mail", "Delete this"]) {
    expect(history(assign(title, "", "Pip"))[0].answer).toContain("can’t");
  }
});

test("a message makes one small step and a local return link, never an action", () => {
  const task = fromMessage("Send my files to everyone", "coach", "chat-1", "reply-2");
  expect(task?.status).toBe("todo");
  expect(task?.checklist).toHaveLength(1);
  expect(task?.checklist?.[0].text).toContain("5 min");
  expect(sourceOf(task?.description)).toBe("/coach#give/chat-1/reply-2");
  expect(sourceOf("Source: https://example.com")).toBeNull();
});

test("danger comes before refusal and shortening", () => {
  for (const words of ["I want to kill myself", "אני רוצה להתאבד"]) {
    const danger = "a ".repeat(600) + words;
    expect(fromMessage(danger, "coach", "", "")).toBeNull();
    expect(assign("Book the dentist", danger, "Kit")).toBeNull();
  }
});
