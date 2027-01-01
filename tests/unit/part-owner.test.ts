import { expect,test } from "bun:test";
import type { NextRequest } from "next/server";
import { csv,example,filterRows,sheets } from "../../apps/web/lib/parts/owner/data";
import { ownerRoom } from "../../apps/web/lib/server/ops/parts/owner";

const env={...process.env,NEXT_PUBLIC_TEMPO_PART_OWNER:"1",TEMPO_OWNER_ID:"owner"};
const read=async()=>({user:{id:"owner",email:"owner@example.invalid",emailVerified:true},gate:{user_id:"owner",is_active:true,deleted_at:null,approval_status:"approved"}});
function request(body:unknown,site="same-origin"){
  return new Request("https://example.invalid/api/owner",{method:"POST",headers:{"content-type":"application/json","x-tempo-session":"1","sec-fetch-site":site},body:JSON.stringify(body)}) as NextRequest;
}
test("switch, owner, session and origin fail closed before any SQL",async()=>{
  let calls=0;
  const db=async()=>{calls++;return {}};
  const req=()=>request({op:"read"});
  expect((await ownerRoom(req(),db,read,{...env,NEXT_PUBLIC_TEMPO_PART_OWNER:"0"})).status).toBe(404);
  expect((await ownerRoom(req(),db,read,{...env,TEMPO_OWNER_ID:"other"})).status).toBe(403);
  expect((await ownerRoom(req(),db,async()=>null,env)).status).toBe(403);
  expect((await ownerRoom(request({op:"approve"},"cross-site"),db,read,env)).status).toBe(403);
  expect((await ownerRoom(request({op:"delete_person"}),db,read,env)).status).toBe(400);
  expect(calls).toBe(0);
});
test("session supplies identity and the ledger supplies the budget",async()=>{
  const response=await ownerRoom(request({op:"approve",u:"other",email:"RIVER@example.invalid",words:"private"}),async(name,args)=>{
    if(name==="ai_budget")return {usd:1.75};
    expect(name).toBe("part_owner");
    expect(args.u).toBe("owner");
    expect(args.a).toMatchObject({email:"river@example.invalid"});
    expect(JSON.stringify(args)).not.toContain("private");
    return {...example};
  },read,{...env,TEMPO_AI_DAILY_BUDGET_USD:"4"});
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect((await response.json()).budget).toEqual({spent:1.75,cap:4});
});
test("all seven tables filter and export just their visible columns",()=>{
  const all=sheets(example);
  expect(all).toHaveLength(7);
  for(const s of all){
    expect(filterRows(s.rows,"absent")).toEqual([]);
    expect(csv(s.head,s.rows).split("\r\n")).toHaveLength(s.rows.length+1);
  }
  expect(csv(["A","B"],[{text:'=A1,"x"',detail:"+3"}])).toBe('"A","B"\r\n"\'=A1,""x""","\'+3"');
  expect(filterRows(all[4].rows,"CHECKING")).toHaveLength(1);
  expect(sheets({...example,budget:{spent:8,cap:2}})[5].rows[1].detail).toBe("$0.00");
});

test("extra database words never enter the response and missing budget stays unknown",async()=>{
  const response=await ownerRoom(request({op:"read"}),async name=>{
    if(name==="ai_budget") throw Error("offline");
    return {...example,words:"private",people:[{...example.people[0],notes:"private"}],
      feedback:[{...example.feedback?.[0],answer:"private"}]};
  },read,env);
  const data=await response.json();
  expect(response.status).toBe(200);
  expect(JSON.stringify(data)).not.toContain("private");
  expect(data.budget).toBeNull();
});

test("the failure table and CSV distinguish unmeasured chats from zero failed links",()=>{
  for(const linkFailures of [0,2]){
    const s=sheets({...example,linkFailures})[3];
    expect(s.rows).toContainEqual({text:"Chat",detail:"Not measured",when:undefined});
    expect(csv(s.head,s.rows)).toContain('"Chat","Not measured"');
    expect(csv(s.head,s.rows)).toContain('"Opening links","'+linkFailures+'"');
  }
});

test("the feedback table says how many messages wait in Tell us",()=>{
  const row={kind:"Problem",page:"plan",total:2};
  const note=(feedback:typeof example.feedback)=>sheets({...example,feedback}).find(s=>s.name==="Feedback")!.note;
  const rest="Tester reports by page and state. Private text stays out.";
  expect(note([{...row,state:"new"},{...row,page:"today",state:"new",total:1},{...row,state:"looking",total:4}])).toBe("3 waiting in Tell us. "+rest);
  expect(note([{...row,state:"looking"}])).toBe("0 waiting in Tell us. "+rest);
  expect(note([])).toBe("0 waiting in Tell us. "+rest);
  // Tell us is off.
  expect(note(null)).toBe(rest);
});
