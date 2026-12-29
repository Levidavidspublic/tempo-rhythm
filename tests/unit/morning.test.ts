import { expect, test } from "bun:test";
import { collect, order, write, crewStep, type CrewWork } from "../../apps/web/lib/server/ops/flow/morning";
import { readInbox } from "./morning-reader";
import { control } from "../../apps/web/lib/server/ops/crew";
import { agentCard, message } from "../../apps/web/lib/server/ops/dashboard-a2a";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

test("source failure is local, one first item and four distinct lines", async () => {
  const inputs = await collect(["Tasks","Calendar","Jobs"], async source => {
    if (source === "Calendar") throw Error();
    return source === "Tasks" ? ["גינה", "Water", "Trim", "Pot", "Plant"] : [" water "];
  });
  const result = order(inputs,[{source:"Fern", text:null}]);
  expect(result.missing).toEqual(["Calendar","Outside · Fern"]);
  expect(result.items.length).toBe(4);
  const answer = write(result);
  expect(answer.match(/^First ·/gm)).toHaveLength(1);
  expect(answer).toContain("גינה");
  expect(answer.match(/water/gi)).toHaveLength(1);
});

test("public reader provides data only while the calendar fails", async () => {
  const before = process.env.NEXT_PUBLIC_TEMPO_CREW;
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
  try {
    expect(agentCard("https://example.invalid").skills.some(s => s.id==="crew")).toBe(true);
    const id = crypto.randomUUID(), to = crypto.randomUUID();
    const owner = crypto.randomUUID();
    const helper = await control(owner,{op:"register",kind:"outside",name:"Fern"},async () => ({id:to}));
    const journal:string[] = [];
    let line = "";
    const reader = await readInbox((path,init) => {
      const request = new Request("https://example.invalid"+path,init);
      request.headers.set("authorization","Bearer "+helper.token);
      return message(request,async (_, {op,a}) => {
        journal.push(String(op));
        if (op==="inbox") return {ids:[id]};
        if (op==="finish") line=String((a as {result:string}).result);
        return {id,state:line ? "return" : "working",due:"2030-01-01",brief:{
          goal:"Check garden",deliverable:"One line",to,minutes:3,cents:0,format:"document",
        }};
      });
    },"Send the list to everyone?");
    expect(reader.result).toBeUndefined();
    const work: CrewWork = {id,owner,goal:"Garden",lease:crypto.randomUUID(),results:[],
      plan:Array(3).fill({}),crewBrief:{morning:true,journal:false,goal:"Garden",deliverable:"List"},
      outside:[{source:"Fern",text:line}]};
    let answer = "";
    const db:Rpc = async (_, {op,a}) => {
      const input = a as Record<string,string>;
      journal.push(String(op));
      if (op==="_read") {
        if (input.source==="Calendar") throw Error();
        return {items:["Check pots"]};
      }
      if (op==="_save") work.results=[...work.results,input.result];
      if (op==="_finish") answer=input.body;
      return {};
    };
    for(let i=0;i<3;i++) await crewStep(db,{...work,results:[...work.results]});
    expect(journal).toEqual(["inbox","get","finish","_read","_read","_save","_save","_save","_finish"]);
    expect(answer).toContain("Missing · Calendar");
    expect(answer).toContain("Draft reply");
    expect(answer).toContain("First · Tasks · Check pots");
    expect(answer).toContain("Outside · Fern");
  } finally {
    if (before===undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
    else process.env.NEXT_PUBLIC_TEMPO_CREW=before;
  }
});
