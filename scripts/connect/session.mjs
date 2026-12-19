import {chromium,expect} from '@playwright/test'
import assert from 'node:assert/strict'
export const origin='https://127.0.0.1:4618'
export {expect,assert}
export const launch=()=>chromium.launch({executablePath:'/usr/bin/chromium',args:['--disable-background-networking','--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=127.0.0.1']})
export const pane='.content > fieldset:not([disabled])'
export const button=(p,name)=>p.getByRole('button',{name,exact:true}).filter({visible:true}).first()
export async function page(browser,width){
 const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width,height:width===390?844:900},timezoneId:'UTC',baseURL:origin})

 p.on('dialog',d=>d.accept())
 p.on('pageerror',e=>console.log('JS error',e.name))
 p.on('response',r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname)})
 p.setDefaultTimeout(13000)
 return p
}
export async function signIn(p,name='ada',beforeVerify){
 const email=name+'@example.invalid'
 await p.goto('/sign-in')
 await p.locator('input[type=email]').fill(email)
 await button(p,'Request sign-in code').click()
 const field=p.locator('#otp-code')
 await field.waitFor()
 if(beforeVerify)await beforeVerify(p)
 const mail=await p.request.post('/__local/mail',{headers:{'x-local-inbox':'1'},data:{email}})
 assert.equal(mail.status(),200)
 await field.fill((await mail.json()).otp)
 await button(p,'Verify code').click()
 if(['ada','ben'].includes(name)){
   await p.locator(pane).waitFor()
   if(await p.locator('[data-screen=onboarding]').isVisible()){
     await p.locator('input[name=name]').fill(name)
     await button(p,'Start my day').click()
     await p.locator('[data-screen=today] '+pane).waitFor()
     console.log('PASS profile onboarding',p.viewportSize().width)
   }
 }
 else await p.getByRole('heading',{name:name==='pending'?'Waiting for approval':'Your access is paused'}).waitFor()
}
export async function visit(p,path){
 const r=await p.goto(path)
 assert.equal(r.status(),200,path)
 await p.locator(pane).waitFor()
 assert.equal(new URL(p.url()).pathname,path)
}
export async function diagnose(p,e){
 console.log(e.name,e.message.split('\n')[0].replace(/[0-9]{6,}/g,'…'),e.stack?.split('\n').filter(l=>l.includes('file:///')).map(l=>l.split('/').pop()))
 if(!p||p.isClosed())return
 console.log(new URL(p.url()).pathname,(await p.locator('body').innerText()).replace(/\d{6,}|[A-Za-z0-9._-]{30,}/g,'…').slice(-650))
}

export async function records(p,path){
 return p.evaluate(async url=>{
   const access=document.cookie.split('; ').find(s=>s.startsWith('insforge_access_token='))?.split('=')[1]
   if(!access)throw Error('Missing local session')
   const response=await fetch(url,{headers:{authorization:'Bearer '+access},redirect:'error'})
   if(!response.ok)throw Error('Local read failed '+response.status)
   return response.json()
 },path)
}
