import {execFileSync} from "node:child_process";
const repo=process.cwd();
export const routes=execFileSync("git",["ls-files","apps/web/app"],{cwd:repo,encoding:"utf8"}).split("\n").filter(f=>f.endsWith("/page.tsx")).map(source=>({source,path:source.slice("apps/web/app".length,-9).replace(/^\/\([^)]+\)/,"")||"/"})).sort((a,b)=>a.path.localeCompare(b.path));
export const slug=p=>p.replace(/[^\w-]+/g,"-").replace(/^-|-$/g,"")||'root';
export function observe(p,get){
 const add=(name,val)=>{const entry=get();if(entry&&!entry[name].includes(val))entry[name].push(val)};
 const safe=url=>{const u=new URL(url);return u.hostname==='127.0.0.1'?u.pathname:"external"};
 p.on("pageerror",e=>add("consoleError",e.name+" "+e.message.split("\n")[0].replace(/https?:\S+/g,"[url]").slice(0,120)));
 p.on("console",msg=>{
  if(msg.type()!=="error")return;
  const value=msg.text().split("\n")[0];
  if(/ERR_BLOCKED_BY_CLIENT/.test(value))return;
  add("consoleError",/token|secret|password|cookie|api.key|bearer/i.test(value)?"[redacted]":value.replace(/https?:\S+/g,"[url]").slice(0,135));
 });
 p.on("response",r=>{if(r.status()>=400)add("failedRequest",r.status()+" "+safe(r.url()))});
 p.on("requestfailed",req=>{
  const why=req.failure()?.errorText;
  if(why==="net::ERR_ABORTED"||why?.startsWith("net::ERR_BLOCKED_BY_CLIENT"))return;
  add("failedRequest",why+' '+safe(req.url()))
 });
}
export function result(surface,path,width,state){
 return {surface,path,width,state,consoleError:[],failedRequest:[],deadLink:[],deadButton:[],wrongContent:[],covered:[],lostAfterReload:[],small:[],overflow:0,controls:[],actions:[],blocked:[],unknown:[]}
}
export const failed=r=>r.overflow>1||['consoleError','failedRequest','deadLink','deadButton','wrongContent','covered','lostAfterReload','small'].some(k=>r[k]?.length);
export const status=r=>failed(r)?"FAIL":r.unknown.length?"UNKNOWN":"PASS";
export async function inspect(p,r,shots){
 await p.locator('body').waitFor({state:'attached'});
 const info=await p.evaluate(()=>{
   const controls=[],small=new Set(),covered=new Set(),clean=s=>(s||'').replace(/\s+/g,' ').trim().slice(0,85);
   const elements=document.querySelectorAll('a,button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[contenteditable=true]');
   let i=-1;
   for(const e of elements){
     ++i;
     if(!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||e.closest('[inert], [aria-hidden=true]'))continue;
     const b=e.getBoundingClientRect();
     if(!b.width||!b.height||b.right<=0||b.left>=innerWidth)continue;
     const label=clean(e.getAttribute('aria-label')||e.labels?.[0]?.innerText||e.innerText||e.title||e.placeholder||e.name||e.id||e.tagName);
     const type=e.tagName.toLowerCase(),disabled=e.matches(':disabled,[aria-disabled=true]');
     const href=e.href?(e.origin===location.origin?e.pathname+e.hash:'external'):undefined;
     const shell=!!e.closest('.tp-topbar,.tp-rail,.tp-tabbar,.tp-coach-fab,.tf>nav,.tf>aside,.tf main>header,.tf>.skip,.tf .skip,.tp-skip');
     controls.push({i,type,label,href,kind:e.type,disabled,shell});
     const x=b.x+b.width/2,y=b.y+b.height/2;
     if(disabled||x<0||x>=innerWidth||y<0||y>=innerHeight)continue;
     // A scrollport clips offscreen items. Verify each such target at the
     // nearest visible edge, and restore the original scroll for the capture.
     const paper=e.closest('.tf main > .content');
     if(paper&&getComputedStyle(paper).overflowY==='auto'){
       const box=paper.getBoundingClientRect();
       if(y<box.top||y>=box.bottom){
         const before=paper.scrollTop;
         paper.scrollTop+=y<box.top?b.top-box.top-8:b.bottom-box.bottom+8;
         const rect=e.getBoundingClientRect(),cy=rect.y+rect.height/2;
         const target=document.elementFromPoint(rect.x+rect.width/2,cy);
         if(!e.contains(target)&&!e.labels?.[0]?.contains(target))covered.add(label+" ← blocked at scroll edge");
         paper.scrollTop=before;
         continue;
       }
     }
     const hit=document.elementFromPoint(x,y);
     const clip=e.closest('.tp-app__main,.tp-rail,.tp-tabbar')?.getBoundingClientRect();
     if(clip&&(y<clip.top||y>clip.bottom))continue;
     if(hit&&!e.contains(hit)&&!e.labels?.[0]?.contains(hit)&&!hit.closest('nextjs-portal'))covered.add(label+" ← "+(hit.closest('button,a,nav,header')?.className||hit.tagName).toString().slice(0,55));
   }
   if(innerWidth<=400){
    for(const e of document.body.querySelectorAll('*')){
     if(e.closest('script,style,svg,[hidden],[inert],[aria-hidden=true],option,.sr-only,.tp-sr-only,nextjs-portal'))continue;
     if(!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue;
     const s=getComputedStyle(e),px=parseFloat(s.fontSize);
     if(px>=16||px===0||s.clipPath!=='none'||s.clip!=='auto')continue;
     const b=e.getBoundingClientRect();
     if(b.width<2||b.height<2||b.right<=0||b.left>=innerWidth)continue;
     const t=clean([...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ')||e.placeholder);
     if(t)small.add(px+'px '+t.slice(0,42));
    }
   }
   const overflow=Math.max(0,document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('main,.tp-app__main,.tf .content')].map(e=>e.scrollWidth-e.clientWidth));
   return {controls,small:[...small],covered:[...covered],overflow,heading:clean(document.querySelector("h1")?.textContent),actual:location.pathname.replace(/[\da-f-]{36}/g,'[id]'),blank:!document.body.innerText.trim()};
 });
 Object.assign(r,info);
 if(r.actual==='/success'&&r.heading==='Payment received')r.wrongContent.push('Unverified payment confirmation on direct visit');
 if(info.blank)r.unknown.push("No rendered text");
 if(shots) {
  const name=[r.surface,slug(r.path),r.width,r.state].join('-')+'.jpg';
  // Playwright otherwise mutates input styles while React can still be hydrating.
  await p.screenshot({caret:"initial",path:shots+'/'+name,type:"jpeg",quality:86,animations:"disabled",timeout:25000});
  r.screenshot=shots.split('/').pop()+'/'+name;
 }
}
