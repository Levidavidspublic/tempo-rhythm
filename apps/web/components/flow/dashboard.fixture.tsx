import { createRoot } from "react-dom/client";
import { LocaleProvider } from "../providers/LocaleProvider";
import { ThemeProvider } from "../providers/ThemeProvider";
import { practice } from "../../lib/insforge/flow/practice";
import { Workspace } from "./App";

async function mount() {
  const { client, account, signOut } = practice();
  const uid = account.user.id;
  account.profile = await client.updateProfile(uid, { onboardedAt: 1, name: "Mira" });
  const day = "2026-12-28";
  await client.create(uid, "user_preferences", { timeZone: "UTC" });
  const projectId = await client.create(uid, "notes", {
    id: crypto.randomUUID(),
    title: "Launch the garden guide",
    body: "",
    pageType: "project",
  });
  for (const [i, title] of [
    "Choose a cover photo",
    "Send Eli the planting guide",
    "Check the links",
    "Pack the seed bags",
  ].entries()) {
    await client.create(uid, "tasks", {
      id: crypto.randomUUID(),
      title,
      projectId,
      priority: "medium",
      status: i === 2 ? "done" : "todo",
      doOn: day,
      dueOn: "2026-12-" + (24 + i),
      energy: i === 1 ? "medium" : "low",
    });
  }
  for (const [i, title] of [
    "Design call with Mara",
    "Demo for Eli",
    "Publish the guide",
    "Launch lunch",
  ].entries()) {
    const startsAtMs = Date.parse(day) + [10, 36, 81, 108][i] * 3600000;
    await client.create(uid, "calendar_events", {
      id: crypto.randomUUID(),
      title,
      startsAtMs,
      endsAtMs: startsAtMs + 3600000,
    });
  }
  for (const name of ["Walk", "Read", "Water", "Write"]) {
    const habitId = await client.create(uid, "habits", {
      id: crypto.randomUUID(),
      name,
      cadence: "daily",
    });
    for (let i = 0; i < 7; i++) {
      if ((i + name.length) % 3 === 0 || name === "Write")
        await client.create(uid, "habit_check_ins", {
          id: crypto.randomUUID(),
          habitId,
          localDate: "2026-12-" + (28 - i),
          checkedAt: Date.parse(day) - 86400000 * i,
          source: "today",
        });
    }
  }
  await client.create(uid, "notes", {
    id: crypto.randomUUID(),
    title: "School garden",
    pageType: "project",
    body: "",
  });
  await client.create(uid, "notes", {
    id: crypto.randomUUID(),
    title: "At the nursery",
    body: "Mara offered to share her notes on growing herbs in shade.",
  });
  for (const [i, title] of ["Publish a field guide", "Learn to grow basil"].entries())
    await client.create(uid, "goals", { title, progressPercent: i ? 40 : 65 });
  for (const [i, n] of [25, 45, 20, 10, 35, 50, 25].entries())
    await client.create(uid, "focus_blocks", {
      id: crypto.randomUUID(),
      startedAtMs: Date.parse(day) - 86400000 * i,
      durationMs: n * 60000,
      label: null,
      taskId: null,
    });
  for (const [title, body] of [
    ["What does a seed need to sprout?", "Water, oxygen and warmth."],
    ["How do roots find water?", "Hydrotropism."],
  ])
    await client.create(uid, "flow_items", {
      id: crypto.randomUUID(),
      title,
      body,
      kind: "card",
      enabled: true,
    });
  createRoot(document.body).render(
    <LocaleProvider>
      <ThemeProvider>
        <Workspace
          session={{ status: "approved", client, account }}
          mock={false}
          path="/insights"
          exit={signOut}
          invalidate={signOut}
        />
      </ThemeProvider>
    </LocaleProvider>
  );
}
void mount();
