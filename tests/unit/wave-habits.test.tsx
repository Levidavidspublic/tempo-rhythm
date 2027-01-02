import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { betaProxy } from "../../apps/web/proxy";
import { createElement as h } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { Progress, Week } from "../../apps/web/components/habits/History";
import { action, countLabel, type Habit, visible, anchor, parts, canGoOn, opensAgain } from "../../apps/web/lib/habits/model";
import { recall, tap, touch } from "../../apps/web/lib/habits/recent";
import { HabitAction } from "../../apps/web/components/habits/HabitAction";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { habits } from "../../apps/web/lib/server/ops/flow/habits";
import { shift } from "../../apps/web/lib/insforge/flow/dates";

const day = "2028-03-01";
const old: Habit = {
  id: "a", version: 1, name: "Read", cadence: "weekly", amount: null, unit: null,
  part: null, days: null, after: null, history: { "2028-02-29": { count: 1, done: true } }
};
const water: Habit = { ...old, id: "b", name: "Water", amount: 4, unit: "glasses", days: 3,
  part: "morning", history: { [day]: { count: 2, done: false } } };

test("Progress counts distinct days with a check, omitting partial and older days", () => {
  const habit = { ...water, history: { ...water.history, ...Object.fromEntries(
    [...Array.from({ length: 23 }, (_, i) => i+1),28].map(n => [shift(day,-n), { count:4, done:true }])
  ) } };
  const html = renderToStaticMarkup(h(Progress, { habit: habit, day }));
  expect(html).toContain("23 of the last 28 days");
  expect(html).not.toMatch(/missed|streak|overdue/i);
  expect(renderToStaticMarkup(h(Progress, { habit: water, day }))).toContain("0 of the last 28 days");
});
test("Week includes leap day and uses the person's week start", () => {
  const html = renderToStaticMarkup(h(Week, { habit: old, day, start: 1 }));
  expect(html).toContain("1 of 1 day");
  expect(html).toContain("Feb 29");
  expect(html).not.toContain("Feb 27");
  expect(renderToStaticMarkup(h(Week, { habit: old, day, start: 0 }))).toContain("Feb 27");
});
test("small days show just one, a choice wins, removed choices do not hide everything", () => {
  const all = [old,water];
  for (const mood of [1,2]) {
    expect(visible(all,mood,null)).toHaveLength(1);
    expect(visible(all,mood,"b")).toEqual([water]);
  }
  expect(visible(all,3,"a")).toEqual([old]);
  expect(visible(all,4,"gone")).toEqual(all);
  expect(visible([],2,null)).toEqual([]);
  expect(visible(all,null,null)).toEqual(all);
});
test("a block supplies a label, never another person's unlisted block", () => {
  const blocks = [{id:"x",title:"Lunch"}];
  expect(anchor("x","",blocks)).toBe("Lunch");
  expect(anchor(""," breakfast ",blocks)).toBe("breakfast");
  expect(anchor("gone","Breakfast",blocks)).toBeNull();
});
test("legacy checks, minutes and custom units have their own actions", () => {
  expect(Object.values(parts)).toEqual(["Morning","Afternoon","Evening","Any time"]);
  expect(action(old)).toBe("Did it");
  expect(action(water)).toBe("+ 1");
  expect(action({...water,unit:"pages"})).toBe("+ 1");
  expect(action({...water,unit:"minutes"})).toBe("Start");
  expect(renderToStaticMarkup(h(Progress, { habit: old, day }))).toContain("1 of the last 28 days");
});
test("session owner wins, the same request id reaches SQL unchanged, stale is refused", async () => {
  const calls: unknown[]=[];
  const input={u:"b",userId:"b",request:"same",browserZone:"ignored"};
  for (let i=0;i<2;i++) await habits({u:"a",op:"add",input,db:async(name,args)=>{
    calls.push([name,args]);return {};
  }});
  expect(calls).toEqual(Array(2).fill(["flow_habits",{u:"a",op:"add",a:{request:"same"}}]));
  await expect(habits({u:"b",op:"undo",input,db:async()=>({error:"stale"})})).rejects.toBeDefined();
});

test("only today's own block can become a cue, and small day comes from Today", async () => {
  const calls: string[] = [];
  const db = async (name: string, args: Record<string, unknown>) => {
    expect(args.u).toBe("owner");
    calls.push(name + "." + args.op);
    if (name === "flow_today") return { plan: { mood: 2 }, blocks: [
      { id: "lunch", title: "Lunch", status: "planned" },
      { id: "hidden", title: "Dinner", status: "skipped" },
    ] };
    return { day, items: [old] };
  };
  const call = (op: string, input: Record<string, unknown>) => habits({ u:"owner", op, input, db });
  expect(await call("list", { mood:5 })).toEqual({
    day, items:[old], mood:2, blocks:[{ id:"lunch",title:"Lunch" }],
  });
  for (const [blockId, after] of [["hidden","Dinner"],["elsewhere","Lunch"],["lunch","Changed"]])
    await expect(call("edit",{blockId,after})).rejects.toMatchObject({code:"stale"});
  expect(calls).not.toContain("flow_habits.edit");
  await call("edit",{blockId:"lunch",after:"Lunch"});
  expect(calls.at(-1)).toBe("flow_habits.edit");
});

test("the beta proxy admits only an approved session at the exact habits POST path", async () => {
  const id = "00000000-0000-4000-8000-00000000000a";
  const request = (suffix = "") =>
    new NextRequest("https://beta.example.invalid/api/flow/habits" + suffix, { method: "POST" });
  const session = (approval_status: string) => async () => ({
    user: { id, email: "tester@example.invalid", emailVerified: true },
    gate: { user_id: id, approval_status, is_active: true, deleted_at: null },
  });
  const approved = await betaProxy(request(), session("approved"));
  expect(approved.headers.get("x-middleware-next")).toBe("1");
  expect((await betaProxy(request(), async () => null)).status).toBe(403);
  expect((await betaProxy(request(), session("pending"))).status).toBe(403);
  expect((await betaProxy(request("/x"), session("approved"))).status).toBe(404);
});

test("one day and one glass are singular on the row and in spoken history", () => {
  expect(countLabel(old,day)).toBe("1 day a week");
  const one = {...water, history:{[day]:{count:1,done:false}}};
  expect(countLabel({...one,amount:1},day)).toBe("1 of 1 glass");
  expect(renderToStaticMarkup(h(Week,{habit:one,day,start:1}))).toContain("1 glass<");
});

const actions = (habit: Habit) => renderToStaticMarkup(h(Context.Provider, { value: {} as View },
  h(HabitAction, { habit, day, record: () => {} })));
const names = (html: string) => [...html.matchAll(/aria-label="([^"]+)"/g)].map(m => m[1]);

test("a goal made larger on a done day can go on, keeps Undo and does not contradict itself", () => {
  const raised = { ...water, amount: 3, history: { [day]: { count: 1, done: true } } };
  expect(canGoOn(raised, day)).toBe(true);
  expect(countLabel(raised, day)).toBe("Done · 1 glass · The goal is now 3");
  const further = { ...raised, history: { [day]: { count: 2, done: true } } };
  expect(countLabel(further, day)).toBe("Done · 2 glasses · The goal is now 3");
  expect(names(actions(further))).toEqual(["Water Undo", "Water + 1"]);
  expect(names(actions(raised))).toEqual(["Water Undo", "Water + 1"]);
  expect(names(actions({ ...raised, unit: "minutes" }))).toEqual(["Water Undo", "Water Start"]);
  const reached = { ...raised, history: { [day]: { count: 3, done: true } } };
  expect(canGoOn(reached, day)).toBe(false);
  expect(countLabel(reached, day)).toBe("3 of 3 glasses · Done");
  expect(names(actions(reached))).toEqual(["Water Undo"]);
  const single = { ...old, history: { [day]: { count: 1, done: true } } };
  expect(countLabel(single, day)).toBe("Done");
  expect(names(actions(single))).toEqual(["Read Undo"]);
  expect(names(actions(water))).toEqual(["Water Undo", "Water + 1"]);
  expect(names(actions(old))).toEqual(["Read Did it"]);
});

test("only a button that switches a tick on and off says pressed", () => {
  const pressed = (habit: Habit) => [...actions(habit).matchAll(/<button[^>]*>/g)].map(([tag]) =>
    [tag.match(/aria-label="([^"]+)"/)?.[1], tag.match(/aria-pressed="([^"]+)"/)?.[1]]);
  const on = (habit: Habit, count: number, done: boolean) => ({ ...habit, history: { [day]: { count, done } } });
  expect(pressed(old)).toEqual([["Read Did it", "false"]]);
  expect(pressed(on(old, 1, true))).toEqual([["Read Undo", "true"]]);
  // Two taps under a goal of two, now one: Undo takes an amount away, and the day may stay done.
  expect(pressed(on(old, 2, true))).toEqual([["Read Undo", undefined]]);
  const three = { ...water, amount: 3 };
  expect(pressed(on(three, 1, true))).toEqual([["Water Undo", undefined], ["Water + 1", undefined]]);
  expect(pressed(on(three, 1, false))).toEqual([["Water Undo", undefined], ["Water + 1", undefined]]);
  expect(pressed(on(three, 3, true))).toEqual([["Water Undo", undefined]]);
  expect(pressed(on({ ...three, unit: "minutes" }, 1, true))).toEqual([["Water Undo", undefined], ["Water Start", undefined]]);
  // The goal was made smaller: Did it confirms the amount that is there.
  expect(pressed(on(three, 3, false))).toEqual([["Water Undo", undefined], ["Water Did it", undefined]]);
  expect(pressed(on(old, 1, false))).toEqual([["Read Undo", undefined], ["Read Did it", undefined]]);
});

test("a done past day opens again only when its amount goes down, under the goal", () => {
  const past = "2028-02-28";
  const at = (count: number, done = true): Habit => ({ ...water, amount: 3, history: { [past]: { count, done } } });
  expect([0, 1, 2, 3, 4].map(n => opensAgain(at(2), past, n))).toEqual([true, true, false, false, false]);
  expect([2, 3, 4].map(n => opensAgain(at(4), past, n))).toEqual([true, false, false]);
  expect(opensAgain(at(2, false), past, 1)).toBe(false);
  expect(opensAgain({ ...water, history: {} }, past, 0)).toBe(false);
});

test("a small day shows one habit: the one just made or touched, then the choice, then the first", () => {
  const all = [old, water];
  for (const mood of [1, 2]) {
    expect(visible(all, mood, null, "b")).toEqual([water]);
    expect(visible(all, mood, "a", "b")).toEqual([water]);
    expect(visible(all, mood, "b", null)).toEqual([water]);
    expect(visible(all, mood, null, "gone")).toEqual([old]);
  }
  expect(visible(all, 3, "a", "b")).toEqual([old]);
  expect(visible(all, 4, null, "b")).toEqual(all);
});

test("what was just touched lasts for this person, this day and until another choice", () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  const now = { day, seen: null, keep: null };
  touch(store, now, "b", tap("owner", null));
  expect(recall(store, "owner", now)).toBe("b");
  expect(recall(store, "other", now)).toBeNull();
  expect(recall(store, "owner", { ...now, day: shift(day, 1) })).toBeNull();
  expect(recall(store, "owner", { ...now, seen: "choice" })).toBeNull();
  map.forEach((_, k) => map.set(k, "not json"));
  expect(recall(store, "owner", now)).toBeNull();
  expect(recall(null, "owner", now)).toBeNull();
});

import { DayRing, dayWords } from "../../apps/web/components/habits/DayRing";

test("the day stays in the person's calendar and partial rings stay open", () => {
  expect(dayWords("2028-02-29")).toBe("29 February 2028");
  const ring = (done: boolean) => renderToStaticMarkup(h(DayRing, { fraction: 0.5, done }));
  expect(ring(false)).toContain('stroke-dasharray="0.5 1"');
  expect(ring(false)).toContain("var(--tp-info)");
  expect(ring(false)).not.toContain("<path");
  expect(ring(true)).toContain("<path");
});
