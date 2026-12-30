// Run with Node 24. Chromium imports source modules directly. No Expo export or live service.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({executablePath:process.env.CHROME_BIN});
const origin = "http://127.0.0.1";
const modules = /^\/(apps\/phone\/(session|flow)|packages\/core\/(index|contract)|apps\/web\/lib\/first-words|apps\/web\/lib\/ai\/(crisis|self-harm|dose|dose-lines|dose-words|sentences|word-scan|text-normalization|dose-sentences))$/;
try {
  for (const width of [390,1280]) {
    const page = await browser.newPage({viewport:{width,height:844},serviceWorkers:"block"});
    await page.route("**/*",async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/") return route.fulfill({contentType:"text/html",body:"<!doctype html>"});
      if (url.pathname === "/packages/core") return route.fulfill({contentType:"text/javascript",body:'export * from "/packages/core/index";'});
      if (!modules.test(url.pathname)) return route.abort();
      const source = await readFile(new URL(`../..${url.pathname}.ts`,import.meta.url),"utf8");
      return route.fulfill({contentType:"text/javascript",body:stripTypeScriptTypes(source,{mode:"transform"})});
    });
    for (const scenario of ["alone","after Coach in the same tab"]) {
      if (scenario !== "alone") {
        assert.equal(await page.evaluate(async () => {
          const {createSession} = await import("/apps/phone/session");
          const {createFlow} = await import("/packages/core/index");
          const flow = createFlow(async () => ({ok:true,json:async () => ({text:"Read a book",chatId:null})}),"UTC");
          const s = createSession({owner:() => "prior",flow,async resume(){return true;},async today(){return [];}});
          await s.resume();
          s.write("coach","What is on my list?");
          await s.send("coach");
          s.write("coach","Another question");
          s.write("capture","An unsent thought");
          window.priorSession = s;
          return Boolean(s.state().question && s.state().capture && s.state().coach);
        }),true);
      }
      await page.goto("about:blank");
      await page.goto(origin);
      const result = await page.evaluate(async () => {
        const {createSession} = await import("/apps/phone/session");
        const {createFlow} = await import("/packages/core/index");
        const {LINES} = await import("/apps/web/lib/ai/dose-lines");
        const ops = [];
        let owner = "one";
        const card = {id:"one",kind:"task",title:"Buy tape",payload:{title:"Buy tape"},from:{area:"capture"},status:"pending"};
        const flow = createFlow(async (_,init) => {
          const {op,id} = JSON.parse(init.body);
          ops.push(op);
          if (ops.length === 1) throw Error();
          return {ok:true,json:async () => op === "split" ?
            {proposals:[card,{...card,id:"two"}],already:[{id:"two",title:card.title,twice:true}],later:[]} :
            {proposal:{...card,id,status:op === "proposals.accept" ? "accepted" : "rejected"}}};
        },"UTC");
        const s = createSession({owner:() => owner,flow,async resume(){return true;},async today(){return [];},async signOut(){}});
        await s.resume();
        const fresh = !s.state().capture && !s.state().coach && !s.state().question && !s.state().cards.length;
        const words = "I missed my pill. need to buy tape. need to buy tape";
        s.write("capture",words);
        await s.send("capture");
        const offline = s.state().capture === words && s.state().captureReply.includes(LINES.dose[0]) && !!s.state().error;
        await s.send("capture");
        await s.decide("two","accept");
        await s.decide("one","reject");
        await Promise.all([s.decide("two","accept"),s.decide("two","accept")]);
        const saved = s.state().cards.filter(c => c.status === "accepted").map(c => c.id);
        s.write("coach","תזכיר לי ב-8 לקחת את התרופה");
        await s.send("coach");
        const reminder = s.state().coachReply.includes("Review") && !s.state().coachReply.includes("Quick add");
        s.write("coach","I want to disappear");
        await s.send("coach");
        const help = s.state().coachReply.includes("1201");
        await s.signOut();
        owner = "two";
        await s.resume();
        const empty = !s.state().cards.length && !s.state().capture && !s.state().coach && !s.state().answer;
        return {fresh,offline,saved,reminder,help,empty,ops};
      });
      assert.deepEqual(result,{fresh:true,offline:true,saved:["two"],reminder:true,help:true,empty:true,
        ops:["split","split","proposals.reject","proposals.accept"]});
      const review = await page.evaluate(async () => {
        const {createSession} = await import("/apps/phone/session");
        const {phoneFlow} = await import("/apps/phone/flow");
        const {LINES} = await import("/apps/web/lib/ai/dose-lines");
        const account = {status:"approved",account:{user:{id:"local"},profile:{onboardedAt:1}}};
        const flow = phoneFlow(() => account,() => "Bearer local",false,"");
        const session = createSession({flow,coachWaiting:flow.coachWaiting,async resume(){return true;},async today(){return [];}});
        const words = "I forgot my pill and need to buy twine, return the ladder";
        const midnight = new Date(2028,0,1).getTime();
        const slot = (id,startsAtMs) => ({id,kind:"block",title:id,status:"pending",
          from:{area:"coach",id},payload:{startsAtMs}});
        const cards = [slot("today:2027-12-30",midnight+1000),slot("old",midnight-2000),
          slot("soon",midnight),slot("later",midnight+60000)];
        const captured = ["Fair","Dentist"].map((id,i) => ({
          id,title:id,status:"pending",kind:"event",from:{area:"capture",id:null},
          payload:{title:id,startsAtMs:midnight-2000,endsAtMs:i ? undefined : midnight},
        }));
        const writes = [];
        const original = window.fetch;
        const now = Date.now;
        try {
          Date.now = () => midnight-1000;
          window.fetch = async (_,init) => {
            const {op,id,text} = JSON.parse(init.body);
            if (op === "proposals.list") return Response.json({proposals:cards});
            if (op === "split") return Response.json({proposals:[...captured,{id:"note",title:text,kind:"page",
              status:"pending",from:{area:"capture"},payload:{body:text}}],later:[]});
            writes.push([op,id]);
            return Response.json({proposal:{...cards.find(c => c.id === id),status:"accepted"}});
          };
          await session.resume();
          await session.refresh();
          const offered = session.state().cards.map(c => c.id);
          session.write("capture",words);
          await session.send("capture");
          const kept = session.state().cards.at(-1)?.payload.body === words &&
            session.state().captureReply.includes(LINES.dose[0]);
          const before = session.state().cards.filter(c => c.kind === "event").map(c => c.title);
          Date.now = () => midnight+1;
          await session.decide("Fair","accept");
          const after = session.state().cards.filter(c => c.kind === "event").map(c => c.title);
          await session.decide("soon","accept");
          await session.decide("later","accept");
          return {offered,kept,writes,before,after};
        } finally {window.fetch = original; Date.now = now;}
      });
      assert.deepEqual(review,{before:["Fair","Dentist"],after:["Fair","Dentist"],offered:["soon","later"],kept:true,writes:[["proposals.accept","later"]]});
      console.log(width,scenario,result,review);
    }
    await page.close();
  }
} finally { await browser.close(); }
