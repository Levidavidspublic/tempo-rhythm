import { signOutButton } from "./part-looks";
import { join } from "node:path";
import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "Read without signing in, plan, move, undo and wish",
  async run({page, width, beta, rows, user, other}) {
    const before=await rows`select id from part_roadmap where user_id=${other.id} order by id`;
    const url = beta + "/roadmap";
    const visitor = await page.context().browser()!.newPage({viewport:{width,height:900}});
    try {
      await visitor.goto(url);
      await expect(visitor.getByRole("heading",{name:"What is coming"})).toBeVisible();
      await visitor.getByRole("button",{name:"My wish box"}).click();
      await expect(visitor.locator("main").getByRole("alert")).toContainText("approved account");
    } finally { await visitor.close(); }
    const button = (name:string)=>page.getByRole("button",{name,exact:true}).first();
    const pictures = process.env.TEMPO_WALK_PICTURES;
    async function picture(name:string) {
      await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
      expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if(pictures) await page.screenshot({path:join(pictures,name+".png"),fullPage:true});
    }
    await page.goto(url);
    await page.emulateMedia({reducedMotion:"reduce"});
    await expect(button("My goal paths")).toBeVisible();
    await picture("plans-"+width);
    await button("My goal paths").press("Enter");
    await button("New path").click();
    await page.getByLabel("Where I am").fill("A sunny windowsill");
    await page.getByLabel("Where I want to be").fill("Grow basil");
    await page.getByLabel("Station name").fill("Find a pot");
    await page.getByLabel("One next step").fill("Check the cupboard");
    await page.getByLabel("Date (optional)").fill("2027-01-08");
    await button("Add station").click();
    await page.getByLabel("Station name").fill("Sow seeds");
    await page.getByLabel("One next step").fill("Ask Jo for seeds");
    await button("Save path").click();
    await expect(button("Move down")).toBeVisible();
    await picture("path-"+width);
    if(width===1280){
      await page.setViewportSize({width:1440,height:960});
      await picture("path-1440");
      await page.setViewportSize({width:768,height:960});
      await page.evaluate(()=>{document.documentElement.dir="rtl";});
      await button("Edit station").click();
      await page.getByLabel("Station name").fill("למצוא עציץ");
      await picture("edit-768");
      await button("Cancel").click();
      await page.evaluate(()=>{document.documentElement.dir="ltr";});
      await page.setViewportSize({width,height:900});
    }
    await button("Move down").click();
    const first=page.locator("main li").first();
    await expect(first).toContainText("Sow seeds");
    await button("Undo").click();
    await expect(first).toContainText("Find a pot");
    await button("List").click();
    await button("Mark done").click();
    await expect(button("Reopen")).toBeVisible();
    await button("Calendar").click();
    await expect(page.getByText("No date",{exact:true})).toBeVisible();
    await page.reload();
    await button("My goal paths").click();
    await button("Grow basil").click();
    await expect(button("Reopen")).toBeVisible();
    await button("All paths").click();
    await rows`insert into notes(user_id,title,body,page_type,created_at,updated_at)
      values(${user.id},'A new garden','Find a spade','plain',1,1)`;
    await button("From a page").click();
    await button("A new garden").click();
    await expect(page.getByLabel("One next step")).toHaveValue("Find a spade");
    await button("Cancel").click();
    await button("From a mind map").click();
    await page.getByLabel(/Paste a mind map/).fill("Visit the park\nFind a bus");
    await button("Preview path").click();
    await expect(page.getByLabel("One next step")).toHaveValue("Find a bus");
    await button("Cancel").click();
    await button("What is coming").click();
    await button("My wish box").click();
    const wish=page.getByLabel("What do you wish Tempo could do?");
    await wish.fill("I want to kill myself");
    const help = page.locator("main section[role=alert]");
    await expect(help).toHaveCount(1);
    await expect(help).toBeInViewport();
    await expect(help.locator('a[href="tel:101"]')).toBeVisible();
    await expect(help.locator('a[href="tel:1201"]')).toBeVisible();
    await button("Close").click();
    await expect(wish).toHaveValue("I want to kill myself");
    await button("Send wish").click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Help is available");
    await expect(help.locator('a[href="tel:101"]')).toBeFocused();
    expect(await rows`select id from part_roadmap where kind='wish' and user_id=${user.id}`).toHaveLength(0);
    await wish.fill("Show a week on my watch.");
    await button("Send wish").click();
    await expect(page.getByText("Received",{exact:true})).toBeVisible();
    await rows`update part_roadmap set state='looking' where user_id=${user.id} and kind='wish'`;
    await page.reload();
    await button("My wish box").click();
    await expect(page.getByText("Being considered")).toBeVisible();
    await picture("wish-"+width);
    await button("Withdraw wish").click();
    await expect(page.getByText("No wishes yet.")).toBeVisible();
    expect(await rows`select id from part_roadmap where user_id=${other.id} order by id`).toEqual(before);
  },
},
{
  name: "All destinations finds Roadmap",
  async run({page, beta}) {
    await page.goto(beta + "/command");
    await page.getByPlaceholder("Find a screen").first().fill("Roadmap");
    const link = page.locator('a[href="/roadmap"]').first();
    await expect(link).toBeVisible();
    await expect(page.getByText("Try another screen name.")).toHaveCount(0);
    await link.click();
    await expect(page.getByRole("heading",{name:"What is coming"})).toBeVisible();
  },
},
...(["paths", "wishes"] as const).map((section): AreaStep => ({
  name: "Account outage keeps " + section,
  async run({page, beta, failInsforge}) {
    const paths = section === "paths";
    await page.goto(beta + "/roadmap");
    await page.getByText(paths ? "My goal paths" : "My wish box",{exact:true}).click();
    if (paths) {
      await page.getByText("New path",{exact:true}).click();
      await page.getByLabel("Where I am").fill("Home");
      await page.getByLabel("Station name").fill("Pack");
      await page.getByLabel("One next step").fill("Find a bag");
    }
    const field = page.getByLabel(paths ? "Where I want to be" : "What do you wish Tempo could do?");
    await field.fill("Keep these words");
    failInsforge("insforge");
    try {
      await page.getByText(paths ? "Save path" : "Send wish",{exact:true}).click();
      await expect(page.locator("main [role=alert]")).toBeVisible();
      await expect(field).toHaveValue("Keep these words");
      await expect(page.locator("main [role=alert]")).not.toContainText("Sign in with");
    } finally { failInsforge(null); }
  },
})),
{
  name: "Cancel and reload keep a path",
  async run({page, beta}) {
    await page.goto(beta + "/roadmap");
    await page.getByText("My goal paths",{exact:true}).click();
    await page.getByText("New path",{exact:true}).click();
    await page.getByLabel("Where I am").fill("My starting point");
    await page.getByText("Cancel",{exact:true}).click();
    await page.reload();
    await page.getByText("My goal paths",{exact:true}).click();
    const resume = page.getByRole("button",{name:/Resume.*My starting point/});
    await expect(resume).toBeVisible();
    await resume.click();
    await expect(page.getByLabel("Where I am")).toHaveValue("My starting point");
  },
},
{
  name: "Leaving and reloading keep an unsent wish",
  async run({page, beta}) {
    await page.goto(beta + "/roadmap");
    await page.getByText("My wish box",{exact:true}).click();
    const box = page.getByLabel("What do you wish Tempo could do?");
    await box.fill("A new view");
    await page.getByText("What is coming",{exact:true}).click();
    await page.getByText("My wish box",{exact:true}).click();
    await expect(box).toHaveValue("A new view");
    await page.reload();
    await page.getByText("My wish box",{exact:true}).click();
    await expect(box).toHaveValue("A new view");
  },
},
{
  name: "Withdraw and undo sending while drafting another wish",
  async run({page, beta}) {
    await page.goto(beta + "/roadmap");
    await page.getByText("My wish box",{exact:true}).click();
    const box = page.getByLabel("What do you wish Tempo could do?");
    const sent = page.getByText("A bigger clock",{exact:true});
    await box.fill("A bigger clock");
    await page.getByText("Send wish",{exact:true}).click();
    await expect(sent).toBeVisible();
    await box.fill("Another idea");
    for (const action of ["Withdraw wish","Undo"]) {
      await page.getByRole("button",{name:action,exact:true}).first().click();
      await expect(sent).toHaveCount(0);
      const undo = page.getByRole("button",{name:"Undo",exact:true}).first();
      await expect(undo).toBeVisible();
      await undo.click();
      await expect(sent).toBeVisible();
      await expect(box).toHaveValue("Another idea");
    }
  },
},
{
  name: "Dark help stays legible",
  async run({page, beta}) {
    await page.goto(beta + "/roadmap");
    await page.getByText("My wish box",{exact:true}).click();
    await page.evaluate(()=>{ document.documentElement.dataset.theme="dark"; });
    const box = page.getByLabel("What do you wish Tempo could do?");
    const send = page.getByText("Send wish",{exact:true});
    await box.fill("I will die of boredom at this conference");
    await send.click();
    const help = page.getByRole("heading",{name:"Help is available"});
    await expect(help).toHaveCount(1);
    const contrast = await help.evaluate(node=>{
      function luminance(rgb:string) {
        const [r,g,b] = rgb.match(/\d+/g)!.map(Number).map(n=>n/255)
          .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
        return 0.2126*r+0.7152*g+0.0722*b;
      }
      return (luminance(getComputedStyle(node).color)+0.05)/
        (luminance(getComputedStyle(node.closest("main")!).backgroundColor)+0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  },
},
{
  name: "One Close allows an ordinary wish",
  async run({page, beta}) {
    await page.goto(beta + "/roadmap");
    await page.getByText("My wish box",{exact:true}).click();
    const box = page.getByLabel("What do you wish Tempo could do?");
    const send = page.getByText("Send wish",{exact:true});
    await box.fill("I will die of boredom at this conference");
    await send.click();
    await expect(page.getByRole("heading",{name:"Help is available"})).toHaveCount(1);
    await page.getByRole("button",{name:"Close",exact:true}).click();
    await send.click();
    await expect(page.locator("main [role=alert]")).toHaveCount(0);
    await expect(box).toHaveValue("");
  },
},
{
  name: "An outline survives Cancel",
  async run({page, beta}) {
    await page.goto(beta + "/roadmap");
    await page.getByText("My goal paths",{exact:true}).click();
    const start = page.getByText("From a mind map",{exact:true});
    await start.click();
    const box = page.getByLabel(/Paste a mind map/);
    await box.fill("Trip\nCheck trains");
    await page.getByText("Cancel",{exact:true}).click();
    await start.click();
    await expect(box).toHaveValue("Trip\nCheck trains");
  },
},
{
  name: "Chosen sign-out clears path, unsent wish and withdrawal from this tab",
  async run({page, beta, flow, signBackIn}) {
    const open = async (name:string) => {
      await page.goto(beta + "/roadmap");
      await page.getByText(name,{exact:true}).click();
    };
    await open("My wish box");
    const box = page.getByLabel("What do you wish Tempo could do?");
    await box.fill("Private red bell");
    await page.getByText("Send wish",{exact:true}).click();
    await page.locator("article").filter({hasText:"Private red bell"}).getByText("Withdraw wish").click();
    await expect(page.getByText("Withdrawn · Private red bell")).toBeVisible();
    await box.fill("Private unsent words");
    await open("My goal paths");
    await page.getByText("New path",{exact:true}).click();
    await page.getByLabel("Where I want to be").fill("Private goal");
    await page.getByText("Cancel",{exact:true}).click();
    await flow("today");
    const kept = () => page.evaluate(() => Object.keys(sessionStorage)
      .filter(key => key.startsWith("tempo:roadmap:")).map(key => sessionStorage.getItem(key)));
    const before = (await kept()).join("");
    for (const words of ["Private red bell","Private unsent words","Private goal"])
      expect(before).toContain(words);
    page.once("dialog", dialog => void dialog.accept());
    await (await signOutButton(page)).click();
    await page.waitForURL(/\/sign-in/);
    expect(await kept()).toEqual([]);
    await signBackIn();
  },
}];

steps.push({
  name: "Sign-out elsewhere clears an open wish and a tab that missed the message",
  async run({page, beta, flow, signBackIn}) {
    await flow("today");
    const open = await page.context().newPage();
    const away = await page.context().newPage();
    const kept = (tab: typeof page) => tab.evaluate(() =>
      Object.keys(sessionStorage).some(key => key.startsWith("tempo:roadmap:")));
    const box = (tab: typeof page) => tab.getByLabel("What do you wish Tempo could do?");
    try {
      for (const tab of [open, away]) {
        await tab.goto(beta + "/roadmap");
        await tab.getByText("My wish box",{exact:true}).click();
        await box(tab).fill("Private second tab");
        expect(await kept(tab)).toBe(true);
      }
      await away.goto("about:blank");
      page.once("dialog", dialog => void dialog.accept());
      await (await signOutButton(page)).click();
      await page.waitForURL(/\/sign-in/);
      await away.goto(beta + "/roadmap");
      await expect(box(open)).toHaveCount(0);
      await expect.poll(() => kept(open)).toBe(false);
      await expect.poll(() => kept(away)).toBe(false);
      await open.reload();
      expect(await kept(open)).toBe(false);
    } finally {
      await open.close();
      await away.close();
      await signBackIn();
    }
  },
});

steps.push({
  name: "Account deletion elsewhere clears only the owner's open wish",
  async run({page, beta, user, other}) {
    await page.goto(beta + "/roadmap");
    await page.getByText("My wish box",{exact:true}).click();
    const box = page.getByLabel("What do you wish Tempo could do?");
    const kept = () => page.evaluate(id =>
      sessionStorage.getItem("tempo:roadmap:v1:" + id), user.id);
    await box.fill("Private draft");
    expect(await kept()).toContain("Private draft");
    const sender = await page.context().newPage();
    try {
      await sender.goto(beta + "/roadmap");
      // The walk server cannot delete accounts. Send Tempo's deletion notification.
      const announce = (id: string) => sender.evaluate(person => {
        const channel = new BroadcastChannel("tempo:account-gone");
        channel.postMessage(person);
        channel.close();
      }, id);
      await announce(other.id);
      await expect(box).toHaveValue("Private draft");
      await page.reload();
      await page.getByText("My wish box",{exact:true}).click();
      await expect(box).toHaveValue("Private draft");
      await announce(user.id);
      await expect(box).toHaveCount(0);
      expect(await kept()).toBeNull();
      await page.reload();
      expect(await kept()).toBeNull();
    } finally {
      await sender.close();
    }
  },
});
