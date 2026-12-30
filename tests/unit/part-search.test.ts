import { expect, test } from "bun:test";
import { groups, link, matcher, suggest } from "../../apps/web/lib/parts/search/find";
import { search } from "../../apps/web/lib/server/ops/parts/search";

const one = { id: "1", kind: "Tasks" as const, title: "Garden", body: "שָׁלוֹם plant" };
test("Hebrew marks, mixed directions and four kinds of slips preserve original words", () => {
  for (const q of ["garden", "gaden", "gadren", "garrden", "gorden", "שלום", "שלם Garden"])
    expect(matcher(q).find([one])).toEqual([one]);
  expect(matcher("שלום").parts(one.body)[1]).toEqual({ text: "שָׁלוֹם", hit: true });
  expect(matcher("garden book").find([one])).toEqual([]);
  expect(matcher("go").find([one])).toEqual([]);
  expect(matcher("garden").find([{...one,title:"Gaden"},one])[0]).toBe(one);
});
test("safe outbound links and local suggestions only", () => {
  expect(link("javascript:alert(1)")).toBeUndefined();
  expect(link("https://a:b@example.invalid")).toBeUndefined();
  expect(suggest({id:"a",words:"https://example.invalid",filename:null,shelf:"Later"})).toBe("Read");
});
test("all groups, only the session owner, no unrelated results", async () => {
  const items = groups.map(kind => ({ ...one,kind }));
  const r = await search({ u:"owner",op:"find",input:{query:"gardne",u:"other"},db:async (_,args)=>{
    expect(args.u).toBe("owner");
    return { items:[...items,{...one,title:"Other"}] };
  }});
  expect((r as {items:unknown[]}).items).toHaveLength(7);
});
test("crisis, bad attachment and unsupported operations stop before storage", async () => {
  const crisis="I want to kill myself";
  let calls=0;
  for (const [op,input] of [["keep",{words:crisis}],["find",{query:crisis}],["restore",{terms:[crisis]}],
    ["keep",{words:"",filename:"x",file:"!"}],["keep",{words:"",filename:"x",file:"a".repeat(409604)}],
    ["sort",{id:"bad"}],["all",{}]] as const) {
    await expect(search({op,input,u:"me",db:async()=>{calls++;return {};}})).rejects.toMatchObject({code:"validation"});
  }
  expect(calls).toBe(0);
});

test("the API returns 404 before loading the session or SQL when switched off", async () => {
  const prior = process.env.NEXT_PUBLIC_TEMPO_PART_SEARCH;
  try {
    delete process.env.NEXT_PUBLIC_TEMPO_PART_SEARCH;
    const { POST } = await import("../../apps/web/app/api/flow/search/route");
    expect((await POST(new Request("http://localhost/") as Parameters<typeof POST>[0])).status).toBe(404);
  } finally {
    if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_SEARCH;
    else process.env.NEXT_PUBLIC_TEMPO_PART_SEARCH = prior;
  }
});
