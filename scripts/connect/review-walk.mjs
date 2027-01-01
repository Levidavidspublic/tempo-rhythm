import {launch,page,signIn,diagnose,button,expect,pane,assert} from './session.mjs'
import {inspect,observe,routes,result,status,slug} from './inspect.mjs'
import {mkdirSync,writeFileSync} from 'node:fs'
const dir='../evidence/review-'+Date.now()
mkdirSync(dir+'/screens',{recursive:true})
console.log(dir)
const paths=['/about','/admin/approvals','/billing','/billing/trial-end','/changelog','/coming-soon','/contact','/dashboard','/page1','/page2','/page3','/pricing','/settings/passkeys','/sign-up','/success']
const b=await launch()
try{
 for(const width of [390,1280]){
  const p=await page(b,width)
  for(const path of ['/admin/approvals','/pricing','/billing','/about']){
    assert.equal((await p.request.get(path,{maxRedirects:0})).status(),403)
  }
  await signIn(p,'ada')
  let r
  observe(p,()=>r)
  for(const path of paths){
   r=result('review',path,width,'entry')
   r.source=routes.find(row=>row.path===path).source
   try{
    const response=await p.goto(path,{waitUntil:'domcontentloaded',timeout:30000})
    r.http=response.status()
    assert.equal(r.http,200)
    if(['/dashboard','/page1','/page2','/page3','/sign-up'].includes(path)){
     await p.locator('[data-screen=today] '+pane).waitFor({timeout:20000})
     assert.equal(new URL(p.url()).pathname,'/today')
    }else{
     assert.equal(response.headers()['x-local-review'],'approved')
     await p.locator('h1').first().waitFor()
    }
    if(path==='/admin/approvals')await expect(p.locator(pane)).toContainText('pending@example.invalid',{timeout:15000})
    if(path==='/billing')await expect(p.locator(pane)).toContainText('Purchases are unavailable')
    if(path==='/billing/trial-end')await expect(p.locator(pane)).toContainText('After a trial ends')
    if(path==='/settings/passkeys')await expect(p.locator('h1')).toContainText('coming soon')
    if(path==='/success'){
     for(const suffix of ['','?checkout_id=local-untrusted-reference']){
      if(suffix)await p.goto(path+suffix)
      await expect(p.locator('h1')).toHaveText('Payment unverified')
      await expect(p.getByText('Back to Tempo')).toBeVisible()
      await expect(p.getByText('Get help with a payment')).toBeVisible()
     }
    }
    await p.evaluate(()=>document.fonts.ready)
    await p.waitForTimeout(600)
    await inspect(p,r,dir+'/screens')
    if(path==='/billing/trial-end'){
      await button(p,'Plan and billing').click()
      await p.locator('[data-screen=billing] '+pane).waitFor()
      await button(p,'Trial status').click()
      await p.locator('[data-screen=trial] '+pane).waitFor()
    }
    if(path==='/coming-soon'){
      const form=p.locator('form[data-join]')
      await expect(form).toHaveAttribute('method','post')
      await p.locator('header a[href="#top"]').click()
      await expect(p).toHaveURL(/#top$/)
    }
    r.status=status(r)
   }catch(e){
    r.status='FAIL'
    r.problem=e.name+' '+e.message.split('\n')[0]
    await diagnose(p,e)
    if(!r.screenshot)await inspect(p,r,dir+'/screens').catch(()=>{})
   }
   if(r.status==='FAIL')process.exitCode=1
   console.log(width,path,r.http,r.status,r.heading,r.small,r.covered,r.overflow,r.failedRequest.slice(0,3),r.consoleError.slice(0,2))
   writeFileSync(dir+'/'+width+'-'+slug(path)+'.json',JSON.stringify(r,null,2))
   r=undefined
  }
  await p.context().close()
  const other=await page(b,width)
  await signIn(other,'ben')
  assert.equal((await other.request.get('/admin/approvals')).status(),403)
  console.log('PASS',width,'admin requires approved admin role')
  await other.context().close()
 }
}finally{await b.close()}
