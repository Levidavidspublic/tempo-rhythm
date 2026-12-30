/** Due reminders the web page already shows. The shell only reads these labels. */

export type DueReminder = { text: string; task: boolean };

function buttonLabels(section: ParentNode): string[] {
  return Array.from(section.querySelectorAll("button")).map((button) => button.textContent?.trim() ?? "");
}

function paragraph(section: ParentNode): string {
  return section.querySelector("p")?.textContent?.trim() ?? "";
}

/** Nag cards, a folded small-day reminder, and a train-1 task reminder card. */
export function dueReminders(root: ParentNode): DueReminder[] {
  const found: DueReminder[] = [];
  for (const section of Array.from(root.querySelectorAll("section"))) {
    const labels = buttonLabels(section);
    const text = paragraph(section);
    if (labels.includes("Do now") && labels.includes("In 10 minutes") && text) found.push({ text, task: false });
    const heading = section.querySelector("h2")?.textContent?.trim();
    if (heading === "Task reminder" && labels.includes("Open task") && text) found.push({ text, task: true });
  }
  if (Array.from(root.querySelectorAll("button")).some((button) => button.textContent?.trim() === "A reminder is waiting"))
    found.push({ text: "A reminder is waiting", task: true });
  return found;
}

function clickNamed(root: ParentNode, name: string): boolean {
  const button = Array.from(root.querySelectorAll("button")).find((item) => item.textContent?.trim() === name);
  if (!button) return false;
  button.click();
  return true;
}

/** A folded card may be expanded, but only the requested row can open a task. */
export function openReminder(root: ParentNode, taskId: string): boolean {
  if (!taskId) return false;
  clickNamed(root, "A reminder is waiting");
  const row = Array.from(root.querySelectorAll<HTMLElement>(".row[data-task]"))
    .find(item => item.dataset.task === taskId);
  const button = row?.querySelector("button");
  if (!button || button.disabled) return false;
  button.click();
  return true;
}
