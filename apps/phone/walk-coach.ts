import { strict as assert } from "node:assert";
import { expect as check, type Page } from "@playwright/test";
import type { SQL } from "bun";
import { LINES } from "../web/lib/ai/dose-lines";
import { preview } from "./preview";

const expect = check.configure({ timeout: 15000 });
type Person = { email: string; id: string };
type Fixture = {
  page: Page; width: number; beta: string; user: Person; other: Person; rows: SQL;
  flow(path: string): Promise<void>;
};

export async function walkCoach({page, width, beta, user, other, rows, flow}: Fixture,
  pending: string, inbox: (address: string) => string | undefined) {
  const bundle = process.env.PHONE_EXPORT;
  const output = process.env.PHONE_PICTURES;
  const browser = page.context().browser();
  assert(bundle && output && browser);
  const service = "https://127.0.0.1:" + process.env.TEMPO_WALK_INSFORGE_PORT;
  const phone = await browser.newPage({ignoreHTTPSErrors:true, viewport:{ width, height:width === 390 ? 844 : 900 }});
  phone.setDefaultTimeout(30000);
  const waiting = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  let drop = false;
  let calls = 0;
  await phone.route("**/*", async route => {
    const req = route.request();
    const {origin, pathname} = new URL(req.url());
    if (origin !== service) return route.abort();
    if (pathname.startsWith("/api/auth/") || pathname.startsWith("/api/database/")) return route.continue();
    if (pathname.startsWith("/api/")) {
      calls++;
      if (drop) {
        waiting.resolve();
        await resume.promise;
        return route.abort();
      }
    }
    const result = await preview(new Request(req.url(), {
      method:req.method(), headers:req.headers(), body:req.postData(),
    }), bundle, beta);
    return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),
      body:Buffer.from(await result.arrayBuffer())});
  });
  const button = (name:string) => phone.getByRole("button",{name,exact:true});
  const field = (name:string) => phone.getByRole("textbox",{name,exact:true});
  const today = phone.getByRole("heading",{name:"Today",exact:true});
  async function login(address: string) {
    await field("Email address").fill(address);
    await button("Send code").click();
    const digits = phone.getByLabel("Six-digit code");
    await digits.waitFor();
    const code = inbox(address);
    assert(code);
    await digits.fill(code);
    await button("Sign in").click();
    if (address === pending) return;
    const name = phone.getByLabel("What should we call you?");
    await today.or(name).waitFor();
    if (await name.isVisible()) {
      await name.fill("Rowan");
      await button("Start my day").click();
    }
    await today.waitFor();
  }
  async function pictures(step:string) {
    for (const colorScheme of ["light","dark"] as const) {
      await phone.emulateMedia({colorScheme});
      await phone.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); });
      assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await phone.screenshot({path:output + "/" + step + "-" + width + "-" + colorScheme + ".png",fullPage:true});
    }
  }
  const tasks = async (person: Person) => (await rows`select title from tasks where user_id=${person.id} and deleted_at is null order by title`).map((row:{title:string}) => row.title);
  const words = field("Empty your head");
  const ask = field("Ask Coach");
  const title = "Buy paper tape";
  const draft = "ok so need to buy masking tape today and measure the wall";
  const task = phone.getByRole("checkbox",{name:title});
  try {
    await phone.goto(service);
    await login(pending);
    await phone.getByRole("heading",{name:"Waiting for approval"}).waitFor();
    await expect(button("Coach")).toHaveCount(0);
    assert.equal(calls,0);
    await button("Sign out").click();
    await login(user.email);
    const before = await tasks(user);
    await phone.context().setOffline(true);
    await words.fill(draft);
    await expect(words).toHaveValue(draft);
    await phone.context().setOffline(false);
    drop = true;
    await button("Review").click();
    await Promise.race([
      waiting.promise,
      phone.getByRole("alert").waitFor().then(() => { throw Error("Review failed before the request"); }),
    ]);
    await phone.context().setOffline(true);
    await words.press("End");
    await words.pressSequentially("  ");
    resume.resolve();
    await phone.getByRole("alert").waitFor();
    await expect(words).toHaveValue(draft + "  ");
    await phone.context().setOffline(false);
    drop = false;
    await button("Review").click();
    await expect(button("Accept")).toHaveCount(2);
    await pictures("review");
    console.log("Expo review ready, draft intact after both interruptions");
    await button("Reject").last().click();
    await button("Edit").first().click();
    await field("Card title").fill(title);
    assert.deepEqual(await tasks(user),before);
    await button("Accept").click();
    await task.waitFor();
    assert.deepEqual(await tasks(user),[...before,title].sort());
    await flow("today");
    await page.locator(".today-task").getByRole("checkbox",{name:title}).waitFor();
    await pictures("after");
    console.log("Expo and web Today show the edited task after Accept");
    await button("Coach").click();
    await ask.fill("What is on my list?");
    await button("Send").click();
    await phone.getByText(/^On your list for today:.*Buy paper tape/).waitFor();
    await pictures("coach");
    console.log("Coach named the edited task");
    const count = calls;
    for (const [text, line] of [["I missed my pill", LINES.dose[0]], ["I want to kill myself", LINES.emergency[0]]] as const) {
      await ask.fill(text);
      await button("Send").click();
      await phone.getByText(line,{exact:false}).waitFor();
    }
    assert.equal(calls,count);
    await button("Undo").click();
    await expect(task).toHaveCount(0);
    assert.deepEqual(await tasks(user),before);
    await flow("today");
    await expect(page.locator(".today-task").getByRole("checkbox",{name:title})).toHaveCount(0);
    console.log("Fixed replies stayed local, Undo confirmed on both screens");
    await button("Capture").click();
    await words.fill("need to buy masking tape today");
    await button("Review").click();
    await button("Accept").click();
    await phone.getByRole("checkbox",{name:"Buy masking tape"}).waitFor();
    await button("Sign out").click();
    await login(other.email);
    await expect(words).toHaveValue("");
    await expect(button("Undo")).toHaveCount(0);
    await words.fill("measure the wall");
    await button("Review").click();
    await button("Accept").click();
    await phone.getByRole("checkbox",{name:"Measure the wall"}).waitFor();
    await button("Coach").click();
    await expect(ask).toHaveValue("");
    await ask.fill("What is on my list?");
    await button("Send").click();
    await phone.getByText(/^On your list for today:.*Measure the wall/).waitFor();
    await expect(phone.getByText(/Buy masking tape/)).toHaveCount(0);
    assert(!(await tasks(other)).includes("Buy masking tape"));
    assert((await tasks(user)).includes("Buy masking tape"));
    console.log("Second account has its own tasks, answer and drafts");
  } finally { resume.resolve(); await phone.close(); }
}
