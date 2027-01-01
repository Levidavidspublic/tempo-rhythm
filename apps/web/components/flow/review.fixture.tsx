import { createRoot } from "react-dom/client";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { newTaskBlock, tempoFence } from "@/lib/editor/markdown-model";
import { fail, uuid } from "@/lib/insforge/flow/contract";
import { calendar } from "@/lib/insforge/flow/dates";
import { practice } from "@/lib/insforge/flow/practice";
import { Workspace } from "./App";

async function mount() {
  const { client, account, signOut } = practice();
  const uid = account.user.id;
  if (location.pathname !== "/onboarding") {
    account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
  }
  const zone = "America/New_York";
  const localDate = calendar(zone).date();
  await client.create(uid, "user_preferences", { timeZone: zone });
  const ids = await client.addPlan(
    uid,
    ["Gone", "One", "Two", "Three"].map((title) => ({
      id: uuid(),
      title,
      dueAt: Date.now(),
    }))
  );
  await client.create(uid, "day_plans", {
    id: uuid(),
    localDate,
    timezone: "UTC",
    status: "committed",
    topTaskIds: ids.slice(0, 3),
  });
  await client.archive(uid, "tasks", ids[0], false);
  const note = await client.create(uid, "notes", {
    id: uuid(),
    title: "Inline",
    body: "Before\n" + tempoFence(newTaskBlock("Toggle")) + "\n",
  });
  const { addPlan, create, update, list } = client;
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  client.update = async (owner, key, id, fields) => {
    if (key === "notes") await pending;
    return update(owner, key, id, fields);
  };
  client.addPlan = async () => {
    client.addPlan = addPlan;
    return fail("rate-limit");
  };
  const removals: string[] = [];
  const archive = client.archive;
  let refuseRemoval = false;
  client.archive = async (...args) => {
    if (!args[3]) {
      removals.push(args[2]);
      if (refuseRemoval) return fail("rate-limit");
      await pending;
    }
    return archive(...args);
  };
  const attempts: string[] = [];
  let loseReply = false;
  let rejectFocus = false;
  client.create = async (owner, key, input) => {
    if (key === "focus_blocks" && rejectFocus) {
      rejectFocus = false;
      fail("unavailable");
    }
    if (key === "memories") {
      attempts.push(String(input.id));
      if (attempts.length === 2) {
        if (!loseReply) fail("rate-limit");
        await create(owner, key, input);
        // The first reconciliation read also fails, forcing a workspace reload.
        client.list = async () => {
          client.list = list;
          return fail("unavailable");
        };
        fail("unconfirmed");
      }
    }
    return create(owner, key, input);
  };
  const root = createRoot(document.body);
  const session = { status: "approved" as const, client, account };
  function open(path: string) {
    root.render(
      <LocaleProvider>
        <ThemeProvider>
          <Workspace
            session={session}
            mock
            path={path === "/note" ? "/notes/" + note : path}
            exit={signOut}
            invalidate={signOut}
          />
        </ThemeProvider>
      </LocaleProvider>
    );
  }
  return {
    open,
    release,
    attempts,
    removals,
    refuseRemoval: () => { refuseRemoval = true; },
    addNote: () => create(uid, "notes", { id: uuid(), title: "Later", body: "Second" }),
    loseReply: () => {
      loseReply = true;
    },
    deleteOne: () => client.archive(uid, "tasks", ids[1], false),
    rejectNextFocus: () => {
      rejectFocus = true;
    },
    profile: async () => (await client.account()).profile,
    sessions: () => client.list(uid, "focus_blocks"),
    notes: () => client.list(uid, "notes"),
    plans: () => client.list(uid, "day_plans"),
    blocks: () => client.list(uid, "time_blocks"),
  };
}

declare global {
  interface Window {
    reviewFixture: Awaited<ReturnType<typeof mount>>;
  }
}
void mount().then((fixture) => {
  window.reviewFixture = fixture;
});
