import { expect, test } from "bun:test";
import { dueReminders, openReminder } from "../core/reminders";

class Node {
  children: Node[] = [];
  dataset: { task?: string } = {};
  textContent = "";
  clicked = 0;
  constructor(
    readonly tag: string,
    text = "",
  ) {
    this.textContent = text;
  }
  append(...nodes: Node[]) {
    this.children.push(...nodes);
    return this;
  }
  querySelectorAll(selector: string): Node[] {
    const found: Node[] = [];
    const want = selector.toLowerCase();
    const walk = (node: Node) => {
      for (const child of node.children) {
        if (child.tag === want) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
  querySelector(selector: string): Node | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  click() {
    this.clicked += 1;
  }
}

function taskCard(body: string) {
  const section = new Node("section");
  section.append(new Node("h2", "Task reminder"), new Node("p", body));
  const open = new Node("button", "Open task");
  section.append(open, new Node("button", "In an hour"), new Node("button", "Skip this one"));
  const row = new Node(".row[data-task]");
  row.dataset.task = "task-one";
  const details = new Node("button", body);
  row.append(details);
  return { section, row, open: details, cardButton: open };
}

test("a train-1 task reminder is due, and a click opens that task", () => {
  const root = new Node("main");
  const { section, open, row, cardButton } = taskCard("Water the herbs");
  root.append(section, row);
  expect(dueReminders(root)).toEqual([{ text: "Water the herbs", task: true }]);
  expect(openReminder(root, "Water the herbs")).toBe(false);
  expect(openReminder(root, "task-one")).toBe(true);
  expect(cardButton.clicked).toBe(0);
  expect(open.clicked).toBe(1);
  expect(openReminder(root, "Something else")).toBe(false);
  expect(open.clicked).toBe(1);
});

test("a folded small-day reminder opens the waiting card and then the task", () => {
  const root = new Node("main");
  const waiting = new Node("button", "A reminder is waiting");
  const { section, open, row, cardButton } = taskCard("Call the clinic");
  root.append(waiting, section, row);
  expect(dueReminders(root).map((item) => item.text)).toEqual(["Call the clinic", "A reminder is waiting"]);
  expect(openReminder(root, "task-one")).toBe(true);
  expect(cardButton.clicked).toBe(0);
  expect(waiting.clicked).toBe(1);
  expect(open.clicked).toBe(1);
});

test("a nag card is still due, and it is not treated as a task open", () => {
  const root = new Node("main");
  const section = new Node("section");
  section.append(new Node("p", "Stand up"), new Node("button", "Do now"), new Node("button", "In 10 minutes"));
  root.append(section);
  expect(dueReminders(root)).toEqual([{ text: "Stand up", task: false }]);
  expect(openReminder(root, "Stand up")).toBe(false);
});
