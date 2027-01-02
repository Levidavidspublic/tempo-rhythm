import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const title = (width: number) => `Seed library ${width}`;
const brief = "Plan a shared garden.";
const message = "@conductor @coach check the notes and suggest a line.";
const after = '{"line": "Plant two rows of peas."}';
const members = [
  ["conductor", "Editor", "Suggest a line for the plan."],
  ["coach", "Reader", "Find notes about peas."],
] as const;

// Optional local pictures, as in the shared parts walk. Never change saved preferences.
async function pictures(page: Page, name: string) {
  const folder = process.env.TEMPO_WALK_PICTURES;
  if (!folder) return;
  const root = page.locator(".tf").first();
  const previous = await root.getAttribute("data-zen-theme");
  try {
    for (const theme of ["light", "dark"]) {
      await root.evaluate((el, value) => el.setAttribute("data-zen-theme", value), theme);
      await page.evaluate(() => document.fonts.ready);
      const width = page.viewportSize()?.width;
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: join(folder, `rooms-${name}-${width}-${theme}.png`) });
    }
  } finally {
    await root.evaluate((el, value) => {
      if (value === null) el.removeAttribute("data-zen-theme");
      else el.setAttribute("data-zen-theme", value);
    }, previous);
  }
}

async function checkFold(summary: Locator, open: boolean) {
  await expect(summary).toHaveCSS("list-style-type", "none");
  await expect(summary.locator("svg")).toBeVisible();
  await expect(summary.locator("svg")).toHaveCSS("rotate", open ? "90deg" : "none");
  expect(await summary.evaluate((el) => (el.parentElement as HTMLDetailsElement).open)).toBe(open);
}

async function fits({ page }: AreaWalk) {
  expect(
    await page.evaluate(() => {
      if (document.documentElement.scrollWidth > innerWidth) return false;
      return Array.from(
        document.querySelectorAll(
          '[data-component="RoomView"] :is(button,input,textarea,dd,li,summary)',
        ),
      ).every((el) => {
        const box = el.getBoundingClientRect();
        return !box.width || (box.left >= 0 && box.right <= innerWidth + 1);
      });
    }),
  ).toBe(true);
}

async function captureRoom({ page, width, user, rows }: AreaWalk) {
  const folder = process.env.TEMPO_ROOM_PICTURES;
  if (!folder) return;
  const [old] = await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
  if (!old) await rows`insert into user_preferences(user_id) values(${user.id})`;
  try {
    for (const theme of ["light", "dark"]) {
      await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
      await page.reload();
      await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
      const card = page.locator('[data-component="ApprovalCard"]').last();
      await card.scrollIntoViewIfNeeded();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: `${folder}/room-${width}-${theme}.png` });
    }
  } finally {
    await rows`update user_preferences set theme=${old?.theme ?? "system"} where user_id=${user.id}`;
  }
}

export const steps: AreaStep[] = [
  {
    name: "create and write the shared brief",
    async run(walk) {
      const { flow, button, page, width, rows, user } = walk;
      await flow("rooms");
      await button("New room").click();
      await page.getByLabel("Room name").fill(title(width));
      for (const name of ["Coach", "Conductor"])
        await page.getByRole("checkbox", { name: new RegExp(name) }).check();
      await button("Create room").click();
      await button("Edit brief").click();
      await page.getByLabel("Purpose", { exact: true }).fill(brief);
      await button("Save brief").click();
      await button("Edit brief").waitFor();
      await page.getByText(brief, { exact: true }).waitFor();
      const rooms =
        await rows`select r.id,b.purpose from rooms r join room_briefs b on r.id=b.room_id
        where r.user_id=${user.id} and r.title=${title(width)}`;
      expect(rooms).toHaveLength(1);
      expect(rooms[0].purpose).toBe(brief);
      await expect(page).toHaveURL(new RegExp("/rooms/" + rooms[0].id + "$"));
      const agents = await rows`select apps from room_agents where room_id=${rooms[0].id}`;
      expect(agents.map((a) => a.apps)).toEqual([[], []]);
      const fold = page.locator("summary").filter({ hasText: "Shared brief" });
      await checkFold(fold, true);
      await fold.scrollIntoViewIfNeeded();
      await pictures(page, "brief");
      await page.locator("summary").filter({ hasText: "Shared brief" }).click();
      await expect(page.getByText(brief, { exact: true })).toBeHidden();
      await checkFold(fold, false);
      await fits(walk);
    },
  },
  {
    name: "give each agent a role and separate permissions",
    needs: ["create and write the shared brief"],
    async run(walk) {
      const { button, page, rows, user, api } = walk;
      const roomId = new URL(page.url()).pathname.split("/").at(-1)!;
      for (const [handle, role, instructions] of members) {
        await button("Set up @" + handle).click();
        const field = page.getByLabel("Role", { exact: true });
        await field.fill(role);
        await page.keyboard.press("Tab");
        const area = page.getByLabel("Instructions", { exact: true });
        await expect(area).toBeFocused();
        expect(await area.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
        await area.fill(instructions);
        await expect(page.getByLabel("Write paper append")).toBeDisabled();
        if (handle === "conductor") {
          await page.getByLabel("Read paper append").check();
          await page.getByLabel("Write paper append").check();
        } else await page.getByLabel("Read paper find").check();
        await fits(walk);
        await button("Save agent").click();
        await page.locator(".room-member").getByText(role, { exact: true }).waitFor();
        const [agent] =
          await rows`select role,instructions,apps from room_agents where user_id=${user.id} and room_id=${roomId} and handle=${handle}`;
        expect(agent).toMatchObject({
          role,
          instructions,
          apps: [{ read: true, write: handle === "conductor" }],
        });
        expect((await api("rooms", "agent", { roomId, handle })).data.agent).toMatchObject(agent);
        expect((await api("rooms", "agent_rooms", { roomId, handle })).data.rooms).toContainEqual({
          id: roomId,
          title: title(walk.width),
        });
      }
    },
  },
  {
    name: "two replies and an exact change",
    needs: ["give each agent a role and separate permissions"],
    async run(walk) {
      const { page, button, rows, api, user, beta } = walk;
      const roomId = new URL(page.url()).pathname.split("/").at(-1)!;
      await page.getByRole("textbox", { name: "Message", exact: true }).fill(message);
      await button("Send").click();
      await expect(page.locator('[data-sender="agent"]')).toHaveCount(2);
      if (walk.width === 390) {
        const send = page.locator('[data-component="RoomComposer"] button[type="submit"]');
        await expect(send).toBeInViewport({ ratio: 0.95 });
        await expect.poll(() => send.evaluate((button) => {
          const box = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(box.x + box.width / 2, box.bottom - 2));
        })).toBe(true);
      }
      const messages =
        await rows`select sender_kind,sender_handle,body from room_messages where room_id=${roomId} and user_id=${user.id} order by created_at`;
      expect(messages).toHaveLength(3);
      expect(messages[0].body).toBe(message);
      expect(
        messages
          .slice(1)
          .map((m) => m.sender_handle)
          .sort(),
      ).toEqual(["coach", "conductor"]);
      const [card] =
        await rows`select id,payload from room_approvals where user_id=${user.id} and room_id=${roomId} and status='pending' and payload ? 'change'`;
      const { id } = card;
      expect((await api("rooms", "change", { id })).data.change).toEqual(card.payload.change);
      const preview = page.locator(".room-change");
      await expect(preview.locator("dd")).toHaveText([
        "paper",
        "append",
        "The current value is unknown.",
        "line Plant two rows of peas.",
      ]);
      await expect(preview.locator("dd").last().locator("strong")).toHaveText("line");
      const fold = preview.locator("summary");
      await checkFold(fold, false);
      await pictures(page, "proposal");
      if (process.env.TEMPO_WALK_PICTURES) {
        const queue = await walk.newPage(page.context());
        try {
          await queue.goto(beta + "/needs-you");
          await queue.locator(".room-change").waitFor();
          await pictures(queue, "yes");
        } finally {
          await queue.close();
        }
      }
      await preview.getByText("Show exact input").click();
      await checkFold(fold, true);
      await fold.press("Space");
      await expect(preview.locator("code")).toBeHidden();
      await fold.press("Enter");
      await expect(fold).toBeFocused();
      await expect(preview.locator("code")).toHaveText(after);
      await expect(preview.locator("code")).toBeVisible();
      expect(await preview.locator("code").textContent()).toBe(after);
      await expect(page.locator('[data-sender="agent"]').filter({ hasText: "From paper, as it came." })).toHaveCount(1);
      for (const op of ["decide", "decide_job"]) {
        const res = await page.request.post(beta + "/api/rooms", {
          headers: { "accept-encoding": "identity", "x-tempo-session": "1" },
          data: { op, id, decision: "approved" },
        });
        expect((await res.json()).ok).toBe(false);
      }
      expect(
        (await api("rooms", "answer_change", { id, digest: "different", yes: true })).data.error,
      ).toBe("stale");
      expect((await api("rooms", "change", { id })).data.change.status).toBe("waiting");
      await fits(walk);
      const plan = page.locator('[data-component="ApprovalCard"][data-reason="plan"]');
      await expect(plan).toContainText("Decision: Ship the beta on Friday");
      await expect(plan).toContainText("Duty: @conductor — Keeps the group on track");
      await expect(plan).toContainText("Open question: Who tests it on a phone?");
      const readBrief = async () =>
        (await rows`select decisions,roles,open_questions from room_briefs where user_id=${user.id} and room_id=${roomId}`)[0];
      expect(await readBrief()).toEqual({ decisions: [], roles: [], open_questions: [] });
      await captureRoom(walk);
      // Nobody else can see the card or say yes to it.
      const [theirs] = await rows`select room(${walk.other.id},'approvals',jsonb_build_object('room',${roomId}::text)) as list,
        room(${walk.other.id},'decide',jsonb_build_object('id',id,'decision','approved')) as yes
        from room_approvals where user_id=${user.id} and room_id=${roomId} and payload ? 'briefSuggestion'`;
      expect(theirs).toEqual({ list: { approvals: [] }, yes: { ok: false, approval: null } });
      // The person's own wording of the duty goes in, not the suggested one.
      await plan.getByRole("button", { name: "Edit", exact: true }).click();
      const duty = plan.getByLabel("Who does what", { exact: true });
      if (walk.width === 390) {
        // Double text and an open keyboard: both numbers stay above it while the words are typed.
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
          Object.defineProperty(visualViewport, "height", { configurable: true, value: 494 });
          visualViewport?.dispatchEvent(new Event("resize"));
        });
        await duty.fill("I want to kill myself");
        for (const number of ["101", "1201"])
          await expect.poll(() => page.locator(`.writing-phones a[href="tel:${number}"]`).evaluate((el) => {
            const box = el.getBoundingClientRect();
            const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            return box.top >= 0 && box.bottom <= 494 && el.contains(top);
          })).toBe(true);
        await pictures(page, "brief-help");
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "";
          Reflect.deleteProperty(visualViewport as object, "height");
          visualViewport?.dispatchEvent(new Event("resize"));
        });
      }
      await duty.fill("@conductor: Keeps us calm");
      await fits(walk);
      await pictures(page, "brief-edit");
      await plan.getByRole("button", { name: "Save and accept", exact: true }).click();
      await expect(plan).toHaveCount(0);
      expect(await readBrief()).toEqual({
        decisions: [{ by: "auto", text: "Ship the beta on Friday" }],
        roles: [{ by: "user", handle: "conductor", duty: "Keeps us calm" }],
        open_questions: [{ by: "auto", text: "Who tests it on a phone?" }],
      });
      await button("Approve").scrollIntoViewIfNeeded();
    },
  },
  {
    name: "decline then approve from two tabs",
    needs: ["two replies and an exact change"],
    async run({ newPage, page, button, rows, user }) {
      const roomId = new URL(page.url()).pathname.split("/").at(-1)!;
      await button("Decline").click();
      await page.getByText(/Declined · @conductor/).waitFor();
      await pictures(page, "receipt");
      await page
        .getByRole("textbox", { name: "Message", exact: true })
        .fill("@conductor propose that line again.");
      await button("Send").click();
      await button("Approve").waitFor();
      const tab = await newPage(page.context());
      try {
        await tab.goto(page.url());
        const second = tab.getByRole("button", { name: "Approve", exact: true });
        await second.waitFor();
        await Promise.all([button("Approve").click(), second.click()]);
        await page.getByText("The app confirmed the change.").waitFor();
        await tab.getByText("The app confirmed the change.").waitFor();
      } finally {
        await tab.close();
      }
      const all =
        await rows`select status,payload from room_approvals where room_id=${roomId} and user_id=${user.id} order by created_at`;
      expect(all).toHaveLength(3);
      expect(all.filter((c) => c.payload.briefSuggestion).map((c) => c.status)).toEqual(["approved"]);
      const cards = all.filter((c) => c.payload.change);
      expect(cards.map((c) => c.status)).toEqual(["declined", "approved"]);
      expect(cards.map((c) => c.payload.change.after)).toEqual([after, after]);
      expect(cards.map((c) => !!c.payload.receipt)).toEqual([false, true]);
    },
  },
  {
    name: "reload and check the other account",
    needs: ["decline then approve from two tabs"],
    async run(walk) {
      const { page, rows, other } = walk;
      await page.reload();
      await page.getByText(brief, { exact: true }).waitFor();
      for (const [, role] of members)
        await expect(page.locator(".room-member").getByText(role, { exact: true })).toBeVisible();
      await expect(page.locator('[data-sender="agent"]')).toHaveCount(3);
      await expect(page.locator('[data-sender="system"]')).toHaveCount(3);
      await expect(page.locator(".room-change")).toHaveCount(0);
      const rid = new URL(page.url()).pathname.split("/").at(-1)!;
      const [check] =
        await rows`select room(${other.id},'get',jsonb_build_object('room',${rid}::text)) as room,
        flow_rooms(${other.id},'agent',jsonb_build_object('roomId',${rid}::text,'handle','coach')) as agent,
        flow_rooms(${other.id},'change',jsonb_build_object('id',id)) as card
        from room_approvals where room_id=${rid} and payload ? 'change' limit 1`;
      expect(check.room.room).toBeNull();
      expect(check.agent.error).toBe("missing");
      expect(check.card.error).toBe("missing");
      await fits(walk);
    },
  },
  {
    name: "save a draft after Tempo updates the brief",
    needs: ["reload and check the other account"],
    async run(walk) {
      const { page, button, flow, rows, user, width } = walk;
      await flow("rooms");
      await button("New room").click();
      await page.getByLabel("Room name").fill("Draft " + width);
      await page.getByRole("checkbox", { name: /Coach/ }).check();
      await button("Create room").click();
      await button("Edit brief").click();
      const purpose = page.getByLabel("Purpose", { exact: true });
      await purpose.fill(brief);
      const id = new URL(page.url()).pathname.split("/").at(-1)!;
      const read = () =>
        rows`select version,purpose,decisions,open_questions from room_briefs where user_id=${user.id} and room_id=${id}`;
      expect((await read())[0].purpose).toBeNull();
      await page
        .getByRole("textbox", { name: "Message", exact: true })
        .fill("@coach what did we decide?");
      await button("Send").click();
      await expect(page.locator('[data-sender="agent"]')).toHaveCount(1);
      const line = { by: "auto", text: "Ship the beta on Friday" };
      const plan = page.locator('[data-component="ApprovalCard"][data-reason="plan"]');
      await expect(plan).toContainText(line.text);
      expect((await read())[0]).toMatchObject({ version: 1, decisions: [], open_questions: [] });
      await plan.getByRole("button", { name: "Accept", exact: true }).click();
      await expect.poll(async () => (await read())[0].decisions).toContainEqual(line);
      await button("Save brief").click();
      await page
        .getByText(
          "The brief changed while you were typing. Your words are still here. Check them, then save.",
        )
        .waitFor();
      await expect(purpose).toHaveValue(brief);
      await expect(page.getByLabel("Decisions", { exact: true })).toHaveValue(line.text);
      await fits(walk);
      await button("Save brief").click();
      await button("Edit brief").waitFor();
      expect((await read())[0]).toMatchObject({ purpose: brief, decisions: [line] });
    },
  },
  {
    name: "compare both tabs before replacing a purpose",
    needs: ["save a draft after Tempo updates the brief"],
    async run(walk) {
      const { page, button, rows, user } = walk;
      const id = new URL(page.url()).pathname.split("/").at(-1)!;
      const purpose = page.getByLabel("Purpose", { exact: true });
      const tab = await walk.newPage(page.context());
      try {
        await tab.goto(page.url());
        await page.getByText(brief, { exact: true }).waitFor();
        await button("Edit brief").click();
        await purpose.fill("Keep these words.");
        for (const saved of ["First revision.", "Second revision."]) {
          await tab.getByRole("button", { name: "Edit brief" }).click();
          await tab.getByLabel("Purpose", { exact: true }).fill(saved);
          await tab.getByRole("button", { name: "Save brief" }).click();
          await tab.getByRole("button", { name: "Edit brief" }).waitFor();
          await tab.getByText(saved, { exact: true }).waitFor();
          await button("Save brief").click();
          await expect(page.getByText("Saved now", { exact: true })).toBeVisible();
          await expect(page.getByText(saved, { exact: true })).toBeVisible();
          await expect(purpose).toHaveValue("Keep these words.");
          await fits(walk);
        }
        await button("Save brief").click();
        await button("Edit brief").waitFor();
        const [row] = await rows`select purpose from room_briefs where user_id=${user.id} and room_id=${id}`;
        expect(row.purpose).toBe("Keep these words.");
      } finally {
        await tab.close();
      }
    },
  },
  {
    name: "an agent without apps keeps braces in the answer",
    needs: ["compare both tabs before replacing a purpose"],
    async run(walk) {
      const { page, button, rows, user } = walk;
      const id = new URL(page.url()).pathname.split("/").at(-1)!;
      const answer = "Write: Dear {name}, thank you for coming.";
      const [coach] =
        await rows`select apps from room_agents where user_id=${user.id} and room_id=${id} and handle='coach'`;
      expect(coach.apps).toEqual([]);
      await page.getByRole("textbox", { name: "Message", exact: true }).fill("@coach write a thank-you template.");
      await button("Send").click();
      await expect(page.locator('[data-sender="agent"]').getByText(answer, { exact: true })).toBeVisible();
      const replies =
        await rows`select sender_kind,sender_handle,body from room_messages
          where user_id=${user.id} and room_id=${id} order by created_at desc limit 1`;
      expect(replies[0]).toMatchObject({ sender_kind: "agent", sender_handle: "coach", body: answer });
      await fits(walk);
    },
  },
  {
    name: "reload after interrupted turns and stop the other agent",
    needs: ["reload and check the other account"],
    async run(walk) {
      const { page, rows, user, width, beta } = walk;
      const [{ id }] = await rows`select id from rooms where user_id=${user.id} and title=${title(width)}`;
      // What remains in Postgres when the process exits. Only one deadline has passed.
      await rows`update room_agents set status='working', turns=jsonb_build_object(gen_random_uuid()::text,
        clock_timestamp()+case when handle='coach' then interval '-1 second' else interval '55 seconds' end)
        where user_id=${user.id} and room_id=${id}`;
      await page.goto(beta + "/rooms/" + id);
      const stop = page.locator('[data-handle="conductor"] [data-action="stop"]');
      await stop.waitFor();
      await page.getByText("@coach did not answer. You can ask again.", { exact: true }).waitFor();
      await expect(page.locator('[data-handle="coach"] [data-status="offline"]')).toBeVisible();
      const stopped = page.waitForResponse((r) =>
        r.url() === beta + "/api/rooms" && r.request().postDataJSON()?.op === "stop");
      await stop.click();
      expect(await (await stopped).json()).toEqual({ stopped: 1 });
      await expect(stop).toHaveCount(0);
      await page.reload();
      await expect(page.locator('[data-status="working"]')).toHaveCount(0);
      await expect(page.getByText("Stopped @conductor.", { exact: true })).toHaveCount(1);
      await fits(walk);
    },
  },
  {
    name: "concurrent post, lost response and a deliberate repeat",
    needs: ["an agent without apps keeps braces in the answer"],
    async run({ page, rows, user, width, beta }) {
      const [{ id }] = await rows`select id from rooms where user_id=${user.id} and title=${"Draft " + width}`;
      const body = "@coach שלום write a thank-you template.";
      const send = async (requestId: string) => {
        const res = await page.request.post(beta + "/api/rooms", {
          headers: { "accept-encoding": "identity", "x-tempo-session": "1" },
          data: { op: "post", room: id, body, requestId },
        });
        expect(res.ok()).toBe(true);
        return res.json();
      };
      const read = () => rows`select sender_kind,body from room_messages
        where user_id=${user.id} and room_id=${id} order by created_at`;
      const before = (await read()).length;
      const key = crypto.randomUUID();
      const [a, b] = await Promise.all([send(key), send(key)]);
      expect(a).toMatchObject({ ok: true, message: { body } });
      expect(b).toEqual(a);
      expect(await send(key)).toEqual(a);
      expect((await read()).slice(before)).toMatchObject([{ sender_kind: "human", body }, { sender_kind: "agent" }]);
      expect((await send(crypto.randomUUID())).message.id).not.toBe(a.message.id);
      expect((await read()).slice(before).map((m) => m.sender_kind)).toEqual(["human", "agent", "human", "agent"]);
    },
  },
  {
    name: "retry the draft once after a lost receipt, then type the same message",
    needs: ["concurrent post, lost response and a deliberate repeat"],
    async run(walk) {
      const { page, button, rows, user, width, beta } = walk;
      const [{ id }] = await rows`select id from rooms where user_id=${user.id} and title=${"Draft " + width}`;
      await page.goto(beta + "/rooms/" + id);
      const body = "@coach More seeds שלום";
      const field = page.getByRole("textbox", { name: "Message", exact: true });
      const sent: string[] = [];
      const release = Promise.withResolvers<void>();
      const retry = Promise.withResolvers<void>();
      const url = beta + "/api/rooms";
      await page.route(url, async (route) => {
        const data = route.request().postDataJSON();
        // Exercise a retry before the first poll can show the saved message.
        if (data.op === "get" && sent.length === 1) await retry.promise;
        if (data.op !== "post") return route.continue();
        sent.push(data.requestId);
        if (sent.length === 2) retry.resolve();
        if (sent.length === 5) await release.promise;
        if (sent.length === 6) return route.fulfill({ json: { ok: false } });
        if (sent.length !== 1 && sent.length !== 4) return route.continue();
        // Commit on the real server, but replace the response before the screen sees it.
        const response = await route.fetch({
          headers: { ...route.request().headers(), "accept-encoding": "identity" },
        });
        expect((await response.json()).ok).toBe(true);
        await route.fulfill({ json: { ok: false } });
      });
      try {
        const answers = page.locator('[data-sender="agent"]');
        await field.fill(body);
        const before = await answers.count();
        await button("Send").click();
        await page.locator('[data-component="RoomComposer"] [role="alert"]').waitFor();
        await expect(field).toHaveValue(body);
        await button("Send").click();
        await expect(field).toHaveValue("");
        await expect(answers).toHaveCount(before + 1);
        expect(sent[0]).toMatch(/^[0-9a-f-]{36}$/);
        expect(sent[1]).toBe(sent[0]);
        await field.fill(body);
        await button("Send").click();
        await expect(field).toHaveValue("");
        await expect(answers).toHaveCount(before + 2);
        expect(sent).toHaveLength(3);
        expect(sent[2]).not.toBe(sent[0]);
        const saved = await rows`select body from room_messages where user_id=${user.id}
          and room_id=${id} and sender_kind='human' and body=${body}`;
        expect(saved).toHaveLength(2);
        await field.fill(body);
        await button("Send").click();
        await expect(answers).toHaveCount(before + 3);
        await expect(page.locator('[data-component="RoomComposer"] [role="alert"]')).toHaveCount(0);
        await expect(field).toHaveValue(body);
        await field.fill("");
        await field.fill(body);
        await button("Send").click();
        await field.fill("Next question שלום");
        release.resolve();
        await expect(answers).toHaveCount(before + 4);
        expect(sent[4]).not.toBe(sent[3]);
        await expect(button("Send")).toBeEnabled();
        await expect(field).toHaveValue("Next question שלום");
        // Even without a visible receipt, clearing and retyping ends the retry.
        await button("Send").click();
        await page.locator('[data-component="RoomComposer"] [role="alert"]').waitFor();
        await field.fill("");
        await field.fill("Next question שלום");
        await button("Send").click();
        await expect(field).toHaveValue("");
        expect(sent[6]).not.toBe(sent[5]);
        await fits(walk);
      } finally {
        retry.resolve();
        release.resolve();
        await page.unroute(url);
      }
    },
  },
  ...[false, true].map((slow): AreaStep => ({
    name: slow ? "retry a visible question while the agent is working" : "retry a visible question after a lost receipt",
    needs: ["concurrent post, lost response and a deliberate repeat"],
    async run({ page, button, rows, user, width, beta }) {
      const [{ id }] = await rows`select id from rooms where user_id=${user.id} and title=${"Draft " + width}`;
      await page.goto(beta + "/rooms/" + id);
      const field = page.getByRole("textbox", { name: "Message", exact: true });
      const body = slow ? "@coach Slow seeds שלום" : "@coach Visible seeds שלום";
      const sent: string[] = [];
      const started = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      let pending: Promise<unknown> | undefined;
      const url = beta + "/api/rooms";
      await page.route(url, async (route) => {
        const data = route.request().postDataJSON();
        if (data.op !== "post") return route.continue();
        sent.push(data.requestId);
        if (sent.length > 1) return route.continue();
        if (slow) {
          // The first request keeps running after the gateway gives up. Only
          // the fake agent waits. All reads and the retry go to the web server.
          const { roomsOp } = await import("../../apps/web/lib/server/ops/rooms");
          pending = roomsOp(user.id, data, {
            db: async (_, { u, op, a }) =>
              (await rows`select room(${u},${op},${JSON.stringify(a)}::text::jsonb) as result`)[0].result,
            adapters: { builtin: {
              kind: "builtin",
              async send() {
                started.resolve();
                await release.promise;
                return { kind: "final", text: "Slow reply שלום" };
              },
            } },
          });
          await Promise.race([started.promise, pending]);
        } else {
          const response = await route.fetch({
            headers: { ...route.request().headers(), "accept-encoding": "identity" },
          });
          expect((await response.json()).ok).toBe(true);
        }
        await route.fulfill({ json: { ok: false } });
      });
      try {
        await field.fill(body);
        const answers = page.locator('[data-sender="agent"]');
        const before = await answers.count();
        const humans = await page.locator('[data-sender="human"]').count();
        await button("Send").click();
        const question = page.locator('[data-sender="human"]').getByText(body, { exact: true });
        await expect(question).toHaveCount(1);
        if (slow) await expect(page.locator('[data-handle="coach"] [data-status="working"]')).toBeVisible();
        await expect(answers).toHaveCount(slow ? before : before + 1);
        await expect(field).toHaveValue(body);
        await expect(button("Send")).toBeEnabled();
        await expect(page.locator('[data-component="RoomComposer"] [role="alert"]')).toHaveCount(0);
        await button("Send").click();
        await expect(field).toHaveValue("");
        release.resolve();
        await pending;
        await expect(answers).toHaveCount(before + 1);
        await expect(question).toHaveCount(1);
        expect(sent).toEqual([sent[0], sent[0]]);
        expect(sent[0]).toMatch(/^[0-9a-f-]{36}$/);
        const saved = await rows`select sender_kind from room_messages
          where user_id=${user.id} and room_id=${id} order by created_at`;
        expect(saved.filter((m) => m.sender_kind === "agent")).toHaveLength(before + 1);
        expect(saved.filter((m) => m.sender_kind === "human")).toHaveLength(humans + 1);
      } finally {
        release.resolve();
        await pending;
        await page.unroute(url);
      }
    },
  })),
  {
    name: "both tabs see a receipt saved after the second tab reloaded",
    needs: ["reload and check the other account"],
    async run({ newPage, page, button, rows, user, width, beta }) {
      const [{ id }] = await rows`select id from rooms where user_id=${user.id} and title=${title(width)}`;
      const url = beta + "/api/flow/rooms";
      const headers = { "accept-encoding": "identity" };
      await page.setExtraHTTPHeaders(headers);
      await page.goto(beta + "/rooms/" + id);
      await page.getByRole("textbox", { name: "Message", exact: true }).fill("@conductor propose that line again.");
      await button("Send").click();
      await button("Approve").waitFor();
      const tab = await newPage(page.context());
      const writing = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      let writes = 0;
      try {
        await tab.setExtraHTTPHeaders(headers);
        await tab.goto(page.url());
        const second = tab.getByRole("button", { name: "Approve", exact: true });
        await second.waitFor();
        const receipt = "The app confirmed the change.";
        const before = await tab.getByText(receipt, { exact: true }).count();
        const approved = tab.getByText(/Approved · @conductor/);
        const decisions = await approved.count();
        // Hold the winning request between the two real database commits.
        const { answerChange } = await import("../../apps/web/lib/server/ops/room-apps");
        await page.route(url, async (route) => {
          const input = route.request().postDataJSON();
          if (input.op !== "answer_change") return route.continue();
          const json = await answerChange({
            u: user.id,
            tools: [{ path: "tools.paper.append", field: "line", read: false }],
            db: async (_, { u, op, a }) =>
              (await rows`select flow_rooms(${u},${op},${JSON.stringify(a)}::text::jsonb) as result`)[0].result,
            async send() {
              writes++;
              writing.resolve();
              await release.promise;
              return "Paper received the line.";
            },
          }, input);
          await route.fulfill({ json });
        });
        await tab.route(url, async (route) => {
          await writing.promise;
          await route.continue({ headers: { ...route.request().headers(), ...headers } });
        });
        await Promise.all([button("Approve").click(), second.click()]);
        await expect(approved).toHaveCount(decisions + 1);
        await expect(second).toHaveCount(0);
        await expect(tab.locator('[data-status="working"]')).toHaveCount(0);
        await expect(tab.getByText(receipt, { exact: true })).toHaveCount(before);
        release.resolve();
        await expect(page.getByText(receipt, { exact: true })).toHaveCount(before + 1);
        await expect(tab.getByText(receipt, { exact: true })).toHaveCount(before + 1);
        expect(writes).toBe(1);
      } finally {
        writing.resolve();
        release.resolve();
        await page.unroute(url);
        await tab.close();
      }
    },
  },
  {
    name: "keep Stop available across the gap between approved turns",
    needs: ["reload and check the other account"],
    async run({ newPage, page, rows, user, width, beta }) {
      const [{ id }] = await rows`select id from rooms where user_id=${user.id} and title=${title(width)}`;
      const tab = await newPage(page.context());
      const done = Promise.withResolvers<void>();
      let decisions = 0;
      let second = false;
      try {
        await tab.setExtraHTTPHeaders({ "accept-encoding": "identity" });
        await tab.route(beta + "/api/rooms", async (route) => {
          const { op } = route.request().postDataJSON();
          if (op === "decide") {
            decisions++;
            await done.promise;
            return route.fulfill({ json: { ok: true } });
          }
          if (op === "approvals") return route.fulfill({ json: { approvals: decisions ? [] : [
            { id: "rule", room_id: id, reason: "instruct", payload: { from: "human", to: "conductor" } },
          ] } });
          const agent = (handle: string, working: boolean) => ({
            id: handle, room_id: id, handle, display_name: handle, status: working ? "working" : "idle",
          });
          return route.fulfill({ json: {
            room: { id, title: title(width) },
            agents: [agent("conductor", false), agent("coach", second)],
            messages: decisions ? [{ id: "reply", sender_kind: "agent", sender_handle: "conductor", body: "@coach continue" }] : [],
          } });
        });
        await tab.goto(beta + "/rooms/" + id);
        await tab.getByRole("button", { name: "Approve", exact: true }).click();
        await tab.getByText("@coach continue", { exact: true }).waitFor();
        await expect(tab.locator('[data-component="ApprovalCard"], [data-status="working"]')).toHaveCount(0);
        second = true;
        await expect(tab.locator('[data-handle="coach"] [data-action="stop"]')).toBeVisible();
        expect(decisions).toBe(1);
      } finally {
        done.resolve();
        await tab.close();
      }
    },
  },
  ...[-1, 1].map((hours): AreaStep => ({
    name: `receipt waits use time in this tab with the clock ${hours} hour off`,
    needs: ["reload and check the other account"],
    async run({ newPage, page, rows, user, width, beta }) {
      const [{ id }] = await rows`select id from rooms where user_id=${user.id} and title=${title(width)}`;
      const tab = await newPage(page.context());
      const created_at = new Date().toISOString();
      const note = (key: string, body: string) => ({
        id: key, created_at, body, sender_kind: "system", artifact: { changeId: key[0] },
      });
      const messages = [note("a", "Approved · @coach · paper append")];
      try {
        await tab.setExtraHTTPHeaders({ "accept-encoding": "identity" });
        // The walk session itself lasts one hour. Skew the room clock after
        // sign-in but before delivering the first approval to the screen.
        const skew = (offset: number) => tab.evaluate((ms) => {
          Date.now = () => new Date().getTime() + ms;
        }, offset);
        let first = true;
        await tab.route(beta + "/api/rooms", async (route) => {
          if (first && route.request().postDataJSON().op === "get") {
            first = false;
            await skew(hours * 3600000);
          }
          await route.fulfill({ json: { room: { id, title: title(width) }, messages, approvals: [] } });
        });
        await tab.goto(beta + "/rooms/" + id);
        const late = tab.getByText(/No confirmation yet/);
        await tab.getByText(/Approved · @coach/).waitFor();
        await expect(late).toHaveCount(0);
        const advance = (ms: number) => tab.evaluate((n) => {
          const now = performance.now.bind(performance);
          performance.now = () => now() + n;
        }, ms);
        await advance(30000);
        messages.push(note("b", "Approved · @conductor · paper append"));
        await expect(tab.getByText(/Approved · @conductor/)).toBeVisible();
        await advance(30000);
        await expect(late).toHaveCount(1);
        await expect(late).toContainText("@coach");
        await advance(30000);
        await expect(late).toHaveCount(2);
        messages.push(note("a-receipt", "The app confirmed the change."));
        await skew(0); // Returning to the tab also rechecks the session.
        await tab.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await expect(late).toHaveCount(1);
        await expect(late).toContainText("@conductor");
      } finally {
        await tab.close();
      }
    },
  })),
];
