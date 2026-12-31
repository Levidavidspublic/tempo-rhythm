import { describe, expect, test } from "bun:test";
import { agenda, blank, examples, fromPage, move, path, requestData } from "../../apps/web/lib/parts/roadmap/model";
import { roadmap } from "../../apps/web/lib/server/ops/parts/roadmap";

const uid = crypto.randomUUID();
const id = crypto.randomUUID();
const goal = {start:"A pot",goal:"Basil",stations:[blank("Seeds","Buy seeds")]};
const save = {op:"save",uid,id,kind:"path",content:goal};
test("Each station needs a step, dates are optional and must exist",()=>{
  expect(path.safeParse(goal).success).toBe(true);
  for(const s of [blank("Pot"," "),{...goal.stations[0],day:"2027-02-29"}])
    expect(path.safeParse({...goal,stations:[s]}).success).toBe(false);
  expect(requestData.safeParse({...save,kind:"wish",content:{words:"A bell"},state:"repaired"}).success).toBe(false);
});
test("Calendar keeps undated steps and does not change path order",()=>{
  const rows=["","2027-02-07","2027-01-03"].map(day=>({...blank(),day}));
  expect(agenda(rows).map(s=>s.i)).toEqual([2,1,0]);
  expect(move(rows,1,-1)).toEqual([rows[1],rows[0],rows[2]]);
  expect(move(rows,0,-1)).toBe(rows);
});
test("Page, outline and coach supply editable drafts",()=>{
  const {topic,branches}=examples.mindMap("Basil\nSeeds\nSoil");
  expect(fromPage(topic,branches.join("\n")).stations.map(s=>s.step)).toEqual(branches);
  expect(examples.coach(topic,"A pot").at(-1)?.title).toBe(topic);
});
describe.serial("Private operations",()=>{
  test("Switch, session, approval, validation and help precede storage",async()=>{
    const flag="NEXT_PUBLIC_TEMPO_PART_ROADMAP";
    const prior=process.env[flag];
    const writes:unknown[]=[];
    const send=(data:unknown,user:string|null=uid,site="same-origin")=>roadmap(
      new Request("https://example.invalid/api/roadmap",{method:"POST",headers:{
        "content-type":"application/json","x-tempo-session":"1","sec-fetch-site":site,
      },body:JSON.stringify(data)}) as Parameters<typeof roadmap>[0],
      async()=>user,async(name,args)=>{writes.push([name,args]);return {items:[]};});
    try {
      delete process.env[flag];
      expect((await send(save)).status).toBe(404);
      process.env[flag]="1";
      expect((await send(save,null)).status).toBe(403);
      expect((await send(save,crypto.randomUUID())).status).toBe(403);
      expect((await send(save,uid,"cross-site")).status).toBe(403);
      expect((await send({...save,content:{}})).status).toBe(400);
      expect((await send({...save,kind:"wish",content:{words:"I want to kill myself"}})).status).toBe(422);
      expect((await send({...save,content:{...goal,stations:[blank("Seeds","I want to kill myself")]}})).status).toBe(422);
      expect(writes).toHaveLength(0);
      expect((await send(save)).status).toBe(200);
      expect(writes).toEqual([["part_roadmap_op",{u:uid,op:"save",a:save}]]);
    } finally {
      if(prior===undefined) delete process.env[flag]; else process.env[flag]=prior;
    }
  });
});

test("Every Roadmap colour has a day and night value", async () => {
  const {tempoWaveColors, tempoWaveColorsDark} = await import("../../packages/ui/src/theme/tokens");
  const css = await Bun.file(new URL("../../apps/web/components/parts/roadmap/roadmap.css", import.meta.url)).text();
  for (const [,name] of css.matchAll(/var\(--tp-([\w-]+)\)/g)) {
    const key = name!.replace(/-([a-z])/g, (_,letter) => letter.toUpperCase());
    for (const palette of [tempoWaveColors, tempoWaveColorsDark]) expect(palette).toHaveProperty(key);
  }
});

test("Chosen sign-out removes Roadmap work even if another flow owns the tab", async () => {
  const {discardWork,roadmapFallback} = await import("../../apps/web/lib/self/discard");
  const entries = new Map([
    ["tempo:flow:tab:v1",JSON.stringify({owner:"other"})],
    ["tempo:roadmap:v1:"+uid,"private"],
    ["tempo:roadmap:v2:"+uid,"private"],
    ["unrelated","keep"],
  ]);
  const store = {
    get length(){ return entries.size; },
    key:(i:number)=>[...entries.keys()][i] ?? null,
    getItem:(key:string)=>entries.get(key) ?? null,
    removeItem:(key:string)=>entries.delete(key),
  };
  roadmapFallback.set(uid,"private");
  discardWork(uid,{localStorage:store,sessionStorage:store});
  expect(roadmapFallback.has(uid)).toBe(false);
  expect([...entries.keys()]).toEqual(["tempo:flow:tab:v1","unrelated"]);
});

test("Chosen sign-out also forgets the memory copy when storage is blocked", async () => {
  const {discardWork,roadmapFallback} = await import("../../apps/web/lib/self/discard");
  roadmapFallback.set(uid,"private");
  discardWork(uid,{
    get localStorage(): never { throw new Error("blocked"); },
    get sessionStorage(): never { throw new Error("blocked"); },
  });
  expect(roadmapFallback.has(uid)).toBe(false);
});
