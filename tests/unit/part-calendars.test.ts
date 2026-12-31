import {expect,test} from "bun:test";
import {calendar} from "../../apps/web/lib/insforge/flow/dates";
import {agenda,initial} from "../../apps/web/lib/parts/calendars/model";
import {importCalendar,publish,readCalendar} from "../../apps/web/lib/parts/calendars/ical";
import {download} from "../../apps/web/lib/parts/calendars/download";

const now=Date.parse("2026-03-01T00:00Z");
const feed=(rows:string)=>"BEGIN:VCALENDAR\nBEGIN:VEVENT\n"+rows+"\nEND:VEVENT\nEND:VCALENDAR";
test("weekly meetings keep the local hour, honour exclusions and single cancellations",()=>{
 const entries=readCalendar(feed(`UID:a
DTSTART;TZID=America/New_York:20260301T090000
DURATION:PT1H
RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=SU
EXDATE;TZID=America/New_York:20260315T090000
SUMMARY:Paint\\,
  blue
END:VEVENT
BEGIN:VEVENT
UID:a
RECURRENCE-ID;TZID=America/New_York:20260322T090000
STATUS:CANCELLED`),"UTC",now);
 expect(entries.map(e=>new Date(e.start).getUTCHours())).toEqual([14,13]);
 expect(entries[0].title).toBe("Paint, blue");
 expect(entries[0].end-entries[0].start).toBe(3600000);
});
test("monthly last Fridays and all-day ends",()=>{
 const events=readCalendar(feed("DTSTART;VALUE=DATE:20260327\nRRULE:FREQ=MONTHLY;COUNT=2;BYDAY=-1FR"),"Asia/Jerusalem",now);
 expect(events.map(e=>calendar("Asia/Jerusalem").date(e.start))).toEqual(["2026-03-27","2026-04-24"]);
 expect(events[0].end-events[0].start).toBe(23*3600000);
});
test("export folds UTF-8 safely and cannot inject a second event",()=>{
 const title="שלום".repeat(30)+"\nBEGIN:VEVENT; A,B\\D";
 const text=publish([{title,id:"a",updated:now,start:null,end:null,from:"2026-03-02",until:"2026-03-04"}]);
 expect(text.split("\r\n").every(line=>Buffer.byteLength(line)<=75)).toBe(true);
 expect(readCalendar(text,"UTC",now)).toEqual([{title,start:now+86400000,end:now+3*86400000,allDay:true}]);
});
test("travel, pause and weekly overnight rest protect gaps and give one warning",()=>{
 const cal=calendar("UTC"), day="2026-03-01",at=(s:string)=>cal.at(day,s);
 const view={...initial,travel:10,pause:15,rest:[{id:"r",name:"Quiet",day:"2026-02-21",weekly:true,start:"23:00",end:"06:00"}]};
 const item={id:"e",version:1,title:"Coffee",startsAtMs:at("10:00"),endsAtMs:at("11:00")};
 const a=agenda(view,cal,day,{events:[item],blocks:[{...item,title:"Write",startsAtMs:at("09:55")}]});
 expect(a.free).toEqual([{start:at("06:00"),end:at("09:50")},{start:at("11:15"),end:at("00:00")+86400000}]);
 expect(a.warning).toContain("Coffee");
 expect(agenda(view,cal,day,{events:[],blocks:[{...item,startsAtMs:at("05:55")}]}).warning).toContain("Quiet");
});
test("private destinations, mixed DNS, redirects, oversized and stalled responses fail closed",async()=>{
 const resolve=async()=>["8.8.8.8"];
 const link="https://calendar.example/feed";
 let calls=0;
 const connect=()=>async()=>{calls++;return new Response(null,{status:302,headers:{location:"https://localhost"}});};
 for(const raw of ["http://calendar.example","https://127.0.0.1","https://[::1]","https://x.local"]) await expect(download(raw,{resolve,connect})).rejects.toThrow();
 await expect(download(link,{resolve:async()=>["8.8.8.8","10.0.0.1"],connect})).rejects.toThrow();
 expect(calls).toBe(0);
 await expect(download(link,{resolve,connect})).rejects.toThrow();
 expect(calls).toBe(1);
 await expect(download(link,{resolve,connect:()=>async()=>new Response("x".repeat(1048577))})).rejects.toThrow();
 await expect(download(link,{resolve:()=>new Promise(()=>{}),timeoutMs:5})).rejects.toThrow();
 expect(await download(link,{resolve,connect:()=>async()=>new Response("ok")})).toBe("ok");
});

import {serveCalendar} from "../../apps/web/lib/server/ops/parts/calendars";
import type {Rpc} from "../../apps/web/lib/server/ops/connect";
test("owner only, sealed storage, stale protection, last good copy, undo and stop sharing",async()=>{
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 let saved:Record<string,unknown>={revision:0};
 const db:Rpc=async(_,{op,a})=>{
  const data=a as Record<string,unknown>;
  if(op==="publish") return data.hash===saved.hash?{events:[]}:{denied:true};
  if(op==="save") saved={...data,revision:Number(saved.revision)+1};
  return structuredClone(saved);
 };
 const path="https://tempo.example/api/parts/calendars";
 const address="https://garden.example/private";
 let broken=false,partial=true;
 const run=(change:unknown,owner="one",revision=saved.revision)=>serveCalendar(new Request(path,{method:"POST",headers:{"content-type":"application/json","x-tempo-session":"1"},body:JSON.stringify({owner,revision,change,zone:"UTC"})}),db,async()=>"one",async raw=>{
   if(raw!==address||broken) throw Error();
   const line="DTSTART:"+new Date().toISOString().replace(/[-:]/g,"").slice(0,15)+"Z";
   return feed(line+(partial?"\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:bad":""));
 },async()=>key);
 expect((await run({op:"read"},"other")).status).toBe(403);
 const result=await (await run({op:"add",address,label:{name:"Garden",colour:"Moss"}})).json();
 expect(result.feeds).toHaveLength(1);
 const utc=calendar("UTC");
 const stale=(view:typeof result)=>agenda(view,utc,utc.date(),{events:[],blocks:[]}).stale;
 expect(result.feeds[0].partial).toBe(true);
 expect(stale(result)).toBe(true);
 partial=false;
 expect(stale(await (await run({op:"refresh"})).json())).toBe(false);
 partial=true;
 const refreshed=await (await run({op:"refresh"})).json();
 expect(refreshed.feeds[0].entries).toHaveLength(1);
 expect(stale(await (await run({op:"read"})).json())).toBe(true);
 expect(JSON.stringify(saved)).not.toContain(address);
 expect(JSON.stringify(result)).not.toContain("cipher");
 expect((await run({op:"stop"},"one",0)).status).toBe(409);
 expect((await (await run({op:"refresh"})).json()).feeds[0].broken).toBe(false);
 broken=true;
 const cached=(await (await run({op:"refresh"})).json()).feeds[0];
 expect(cached.broken).toBe(true);
 expect(cached.entries).toHaveLength(1);
 await run({op:"remove",id:cached.id});
 expect((await (await run({op:"undo"})).json()).feeds).toHaveLength(1);
 const {token}=await (await run({op:"share"})).json();
 expect(JSON.stringify(saved)).not.toContain(token);
 const get=()=>serveCalendar(new Request(path+"?key="+token),db,async()=>null);
 expect((await get()).status).toBe(200);
 await run({op:"stop"});
 expect((await get()).status).toBe(404);
});

const meeting = "SUMMARY:Meeting\nDTSTART:20260301T090000Z";
const pair = (other: string) => feed(meeting+"\nEND:VEVENT\nBEGIN:VEVENT\n"+other);
test("Outlook Eastern meetings follow daylight saving", () => {
 const data = feed("DTSTART;TZID=Eastern Standard Time:20260301T090000\nRRULE:FREQ=WEEKLY;COUNT=2")
   .replace("BEGIN:VEVENT","BEGIN:VTIMEZONE\nTZID:Eastern Standard Time\nEND:VTIMEZONE\nBEGIN:VEVENT");
 expect(readCalendar(data,"UTC",now).map(e=>new Date(e.start).getUTCHours())).toEqual([14,13]);
});
for (const date of ["20260301T100000Z","20150301T100000Z","20260301"]) {
 test("equal endpoints preserve other events "+date,()=>{
   const entries=readCalendar(pair("DTSTART:"+date+"\nDTEND:"+date),"UTC",now);
   expect(entries.some(e=>e.title==="Meeting")).toBe(true);
   if(date==="20260301") expect(entries.find(e=>e.allDay)?.end).toBe(now+86400000);
 });
}
for (const [year,size] of [[1604,2],[1980,15]]) {
 test("yearly birthdays from "+year,()=>{
   const data=feed(Array(size).fill("DTSTART:"+year+"0612\nRRULE:FREQ=YEARLY").join("\nEND:VEVENT\nBEGIN:VEVENT\n"));
   expect(readCalendar(data,"UTC",now).filter(e=>e.start===Date.parse("2026-06-12"))).toHaveLength(size);
 });
}
test("first weekday of each month and inclusive date-only end",()=>{
 const data=feed("DTSTART:20260302T090000Z\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=1;UNTIL=20260501");
 expect(readCalendar(data,"UTC",now).map(e=>new Date(e.start).toISOString().slice(0,10))).toEqual(["2026-03-02","2026-04-01","2026-05-01"]);
});
test("unsupported event and bad override leave readable meetings intact",()=>{
 for(const bad of ["DTSTART:20260302\nRRULE:FREQ=HOURLY","UID:b\nRECURRENCE-ID:bad\nDTSTART:20260302"]) {
   expect(readCalendar(pair(bad),"UTC",now).map(e=>e.title)).toEqual(["Meeting"]);
 }
});
test("an explicit zero duration is valid but a missing duration value is not",()=>{
 const data=(duration:string)=>importCalendar(pair("DTSTART:20260301T093000Z\nDURATION:"+duration),"UTC",now);
 expect(data("PT0S").partial).toBe(false);
 expect(data("PT0S").entries[1].end).toBe(data("PT0S").entries[1].start);
 for(const invalid of ["P","PT","P1DT"]) {
   expect(data(invalid).partial).toBe(true);
   expect(data(invalid).entries.map(e=>e.title)).toEqual(["Meeting"]);
 }
});
test("a bad rule rolls back its extra dates and a valid last weekday still imports",()=>{
 const data=feed("DTSTART:20260302\nRDATE:20260307\nRRULE:FREQ=HOURLY\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20260331\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=3");
 const result=importCalendar(data,"UTC",now);
 expect(result.partial).toBe(true);
 expect(result.entries.map(e=>new Date(e.start).toISOString().slice(0,10))).toEqual(["2026-03-31","2026-04-30","2026-05-29"]);
});
