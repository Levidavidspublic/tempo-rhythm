import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { betaProxy } from "../../apps/web/proxy";
import { createElement as h } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { Progress, Week } from "../../apps/web/components/habits/History";
import { action, countLabel, type Habit, visible, anchor, parts } from "../../apps/web/lib/habits/model";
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
    [...Array.from({ length: 23 }, (_, i) => i+1),32].map(n => [shift(day,-n), { count:4, done:true }])
  ) } };
  const html = renderToStaticMarkup(h(Progress, { habit: habit, day }));
  expect(html).toContain("23 of the last 32 days");
  expect(html).not.toMatch(/missed|streak|overdue/i);
  expect(renderToStaticMarkup(h(Progress, { habit: water, day }))).toContain("0 of the last 32 days");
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
  expect(renderToStaticMarkup(h(Progress, { habit: old, day }))).toContain("1 of the last 32 days");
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
