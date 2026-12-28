// Disposable loopback harness. Never included by the web app. No provider credentials.
import https from 'node:https'
import http from 'node:http'
import {randomBytes,randomInt,createHmac} from 'node:crypto'
import {execFileSync,spawn} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {people,ids,query} from './local-db.mjs'
const ip='127.0.0.1', port=4618, host=ip+':'+port, origin='https://'+host
if(process.env.NEXT_PUBLIC_INSFORGE_URL!==origin) throw Error('Run using local-env.sh')
const pem=process.env.TMPDIR+'/localhost-'+process.pid+'-'+Date.now()+'.crt'
const key=execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout','-','-out',pem,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:['ignore','pipe','ignore']})
const admin=randomBytes(32).toString('hex')
const signer=randomBytes(32)
const project=process.env.LOCAL_REVIEW==='1'?'../runtime/review/':''
const app=spawn(process.execPath,[project+'apps/web/.next/standalone/apps/web/server.js'],{
  env:{...process.env,HOSTNAME:'localhost',NODE_OPTIONS:'--dns-result-order=ipv4first',PORT:'4619',NODE_EXTRA_CA_CERTS:pem,INSFORGE_API_KEY:admin},
  stdio:['ignore','ignore','pipe']
})
app.stderr.on('data',chunk=>console.error('Next stderr',chunk.toString().match(/Error: [a-zA-Z ]{1,40}/)?.[0]??'check response'))
app.on('exit',code=>process.exit(code??0))
process.on('exit',()=>app.kill())
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>process.exit())
const mailbox=new Map(), sessions=new Map()
const sign = data=>createHmac('sha256',signer).update(data).digest('base64url')
function session(user) {
  const exp=Math.floor(Date.now()/1000)+7200
  const encode = obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
  const data=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:user.id,exp,jti:randomBytes(18).toString('hex')})
  const accessToken=data+'.'+sign(data)
  sessions.set(accessToken,{user,exp})
  return {user,accessToken,refreshToken:randomBytes(32).toString('hex'),csrfToken:randomBytes(32).toString('hex')}
}
const server=https.createServer({key,cert:readFileSync(pem)}, async (req,res)=>{
  const reply=(status,data={})=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'})
    res.end(JSON.stringify(data))
  }
  if(req.headers.host!==host || (req.headers.origin && req.headers.origin!==origin) || req.headers['sec-fetch-site']==='cross-site') return reply(403)
  const url=new URL(req.url,origin), path=url.pathname
  if(url.origin!==origin) return reply(403)
  if(path==='/__local/start' && req.method==='GET'){
    res.writeHead(200,{'content-type':'text/html;charset=utf-8','cache-control':'no-store','x-frame-options':'DENY'})
    return res.end(readFileSync('scripts/connect/local-start.html'))
  }
  if(!/^\/(?:api\/(?:auth\/(?!insforge\/)|database\/)|__local\/)/.test(path)){
    const proxy=http.request({hostname:ip,port:4619,path:req.url,method:req.method,
      headers:{...req.headers,'x-forwarded-host':host,'x-forwarded-proto':'http'}},upstream=>{
        if(upstream.headers.location) upstream.headers.location=upstream.headers.location.replace('http://'+host+'/',origin+'/').replace('http://127.0.0.1:4619/',origin+'/')
        res.writeHead(upstream.statusCode,upstream.headers)
        upstream.pipe(res)
      })
    proxy.on('error',()=>{if(!res.headersSent)reply(502)})
    req.pipe(proxy)
    return
  }
  try{
    let raw=''
    for await(const buf of req){raw+=buf;if(raw.length>7000000)return reply(413)}
    const input=raw?JSON.parse(raw):{}
    const credential=req.headers.authorization?.replace(/^Bearer /,'')
    const entry=sessions.get(credential)
    const user=entry?.exp>Date.now()/1000?entry.user:null
    const post=req.method==='POST'
    if(path==='/api/auth/email/send-otp' && post){
      if(people.has(input.email)){
        const otp=String(randomInt(100000,1000000))
        mailbox.set(input.email,{otp,deadline:Date.now()+120000,tries:0})
      }
      return reply(200,{success:true})
    }
    // A fake inbox, separate from verification. Restrict it to same-origin local tests.
    if(path==='/__local/mail' && post && req.headers['x-local-inbox']==='1'){
      const letter=mailbox.get(input.email)
      if(!letter || letter.deadline<Date.now())return reply(404)
      return reply(200,{otp:letter.otp})
    }
    if(path==='/api/auth/sessions' && post){
      const letter=mailbox.get(input.email)
      if(!letter || ++letter.tries>5 || letter.deadline<Date.now() || input.method!=='otp' || letter.otp!==input.otp)
        return reply(400,{message:'Invalid code'})
      mailbox.delete(input.email)
      return reply(200,session(people.get(input.email)))
    }
    if(path==='/api/auth/logout' && post){
      sessions.delete(credential)
      return reply(200,{success:true})
    }
    const privileged=credential===admin || req.headers['x-api-key']===admin
    if(!user && !privileged)return reply(401,{message:'Unauthorized'})
    if(path==='/api/auth/sessions/current')return reply(200,{user})
    if(path==='/__local/ids')return reply(200,ids[user.email.split('@')[0]]??{})
    if(!path.startsWith('/api/database/'))return reply(404)
    const result=await query(url,req.method,input,user?.id,privileged,req.headers.accept?.includes('vnd.pgrst.object'))
    if(req.method!=='GET' && !path.includes('premium')) console.log('accepted',req.method,path)
    return reply(200,result)
  }catch(e){
    console.error('Denied',req.method,path.replace(/[^a-z_/-]/gi,''),e.code??e.name,e.column??'',e.constraint??'')
    return reply(400,{message:'Request rejected',code:e.code})
  }
})
server.listen(port,ip,()=>console.log('Loopback only',origin+'/__local/start'))
