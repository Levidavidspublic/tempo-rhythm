import {launch,page,records,signIn,diagnose,expect,pane,assert} from './session.mjs'
import {inspect,observe,routes,result,status,slug} from './inspect.mjs'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
const part=Number(process.argv[2])
assert.ok([1,2].includes(part))
assert.equal(routes.length,77)
const patterns=routes.filter((r,i)=>i%2===part-1 && (!process.argv[3] || process.argv.slice(3).includes(r.path)))
const dir='../evidence/walk-'+part+'-'+Date.now()
mkdirSync(dir+'/screens',{recursive:true})
console.log(dir)
const closed='/about /admin/approvals /billing /billing/trial-end /changelog /coming-soon /contact /dashboard /page1 /page2 /page3 /pricing /settings/passkeys /sign-up /success'.split(' ')
const publicPages=['/','/privacy','/terms','/sign-in','/sign-in/verify']
const defs=Array.from(readFileSync('apps/web/components/flow/routes.ts','utf8').matchAll(/(\w+): route\(\s*"([^"]+)",\s*"([^"]+)"/g))
const b=await launch()
try{
 for(const width of [390,1280]){
  const p=await page(b,width)
  let r
  observe(p,()=>r)
  await signIn(p,part===1?'ada':'ben')
  const ids=await records(p,'/__local/ids')
  assert.ok(ids.project)
  for(const {path,source} of patterns){
   const param=path.includes('/week/')?'2026-W51':path.includes('/marketplace/')?'reading-list':ids[path.startsWith('/p/')?'note':path.includes('/preview/')?'preview':path.split('/')[1].slice(0,-1)]
   const target=path.replace(/\[\w+\]/,param)
   r=result('signed',path,width,'entry')
   r.source=source
   try{
    const response=await p.goto(target,{waitUntil:'domcontentloaded',timeout:30000})
    r.http=response.status()
    r.redirect=response.request().redirectedFrom()!==null
    if(closed.includes(path)){
      assert.equal(r.http,404)
      assert.equal((await p.locator('body').innerText()).trim(),'Not found')
      assert.equal(new URL(p.url()).pathname,path.match(/^\/page\d$/)?'/dashboard':target)
      r.status='CLOSED'
    }else{
      assert.equal(r.http,200)
      if(!publicPages.includes(path)){
        const key=path==='/onboarding'?'/today':path.startsWith('/p/')?'/notes/:id':path.startsWith('/week/')?'/week':path.replace(/\[\w+\]/,':id')
        const [,screen,,title]=defs.find(m=>m[2]===key)
        await p.locator('[data-screen="'+screen+'"] '+pane).waitFor({timeout:22000})
        await expect(p.locator('h1')).toHaveText(title)
        await expect(p.locator('.content')).not.toContainText('This item is unavailable.')
        await expect(p.locator('.content')).not.toContainText('Couldn’t')
        r.screen=screen
      }else{
        await p.locator('h1').first().waitFor()
        if(path==='/sign-in')await expect(p.locator('h1')).toHaveText('Welcome back')
        if(path==='/sign-in/verify')await expect(p.locator('h1')).toHaveText('Request a new code')
      }
      assert.equal(new URL(p.url()).pathname,path==='/onboarding'?'/today':target)
      await p.evaluate(()=>document.fonts.ready)
      await p.waitForTimeout(330)
      assert.equal(await p.locator('[role=alert]:visible:not(#__next-route-announcer__)').count(),0)
    }
    await inspect(p,r,dir+'/screens')
    r.status??=status(r)
   }catch(e){
    r.status='FAIL'
    r.problem=e.name+' '+e.message.split('\n')[0].slice(0,125)
    await diagnose(p,e)
    await inspect(p,r,dir+'/screens').catch(()=>{})
   }
   if(r.status==='FAIL')process.exitCode=1
   console.log(width,path,r.http,r.status,r.heading,r.small,r.covered,r.overflow,r.failedRequest.slice(0,3))
   writeFileSync(dir+'/'+width+'-'+slug(path)+'.json',JSON.stringify(r,null,2))
   r=undefined
  }
  await p.context().close()
 }
}finally{await b.close()}
