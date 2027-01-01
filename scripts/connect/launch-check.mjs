import {launch,page,diagnose,pane,expect,assert,origin} from './session.mjs'
import {mkdirSync} from 'node:fs'
const b=await launch(),dir='../evidence/start-'+Date.now()
mkdirSync(dir,{recursive:true})
console.log(dir)
let p
try{
 for(const width of [390,1280]){
  p=await page(b,width)
  const email='local@example.invalid'
  const html=await (await p.request.get('/')).text()
  assert.match(html,/<form[^>]*data-join[^>]*method="post"/)
  assert.match(html.split('data-join')[1].split('</form>')[0],/<button[^>]*disabled/)
  const responses=[428,503,200]
  await p.route('**/api/waitlist',route=>{
   assert.equal(route.request().method(),'POST')
   assert.equal(route.request().postDataJSON().email,email)
   return route.fulfill({status:responses.shift(),json:{}})
  })
  await p.goto('/')
  const field=p.locator('#tf-email-hero')
  await field.fill(email)
  const submit=p.locator('[data-join] button')
  await submit.click()
  await p.getByText(/didn't go through/).waitFor()
  await expect(field).toHaveValue(email)
  await submit.click()
  await p.locator('[data-joined]').waitFor()
  assert.equal(p.url(),origin+'/')
  assert.equal(responses.length,0)
  await p.locator('header a[href="#top"]').click()
  await expect(p).toHaveURL(/#top$/)
  console.log('PASS',width,'initial POST and disabled submit, simulated retry, retained address, success, logo')
  await p.goto('/__local/start')
  const newTab=p.waitForEvent('popup')
  await p.locator('[data-person=ada]').click()
  const planner=await newTab
  await planner.locator(pane).waitFor({timeout:40000})
  const start=planner.getByRole('button',{name:'Start my day'})
  if(await start.isVisible())await start.click()
  await planner.locator('[data-screen=today] '+pane).waitFor({timeout:20000})
  await planner.screenshot({path:dir+'/'+width+'-today.png'})
  console.log('PASS',width,'launcher supplied code to sign-in form and opened planner')
  await p.context().close()
 }
}catch(e){await diagnose(p,e);process.exitCode=1}finally{await b.close()}
