// Local only. Use the same managed-role bootstrap as proof.ts, then run all
// client queries under the database role and subject attached to that session.
import {PGlite} from '@electric-sql/pglite'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const read = path => readFileSync(path,'utf8')
const db = new PGlite()
await db.exec(read('scripts/insforge-local/stub.sql'))
const files = readdirSync('insforge/migrations').filter(x=>x.endsWith('.sql')).sort()
for (const name of files) {
  assert.match(name,/^\d{14}_[a-z0-9-]+\.sql$/)
  await db.exec('begin; set local role project_admin;\n'+read('insforge/migrations/'+name)+'\ncommit;')
  console.log('applied',name)
}
const people = new Map()
const seedTime=Date.now()-60000
const ids = {}
for (const name of ['ada','ben','pending','outsider']) {
  const email = name+'@example.invalid', id = randomUUID()
  const status = name==='pending' ? 'pending' : name==='outsider' ? 'revoked' : 'approved'
  await db.query('insert into auth.users(id,email,email_verified) values ($1,$2,true)',[id,email])
  await db.query('update account_gate set approval_status=$2 where user_id=$1',[id,status])
  people.set(email,{email,id,emailVerified:true})
  if (status!=='approved') continue
  if(name==='ada' && process.env.LOCAL_REVIEW==='1') await db.query("update account_gate set role='admin' where user_id=$1",[id])
  await db.query('update profiles set name=$2,onboarded_at=null where user_id=$1',[id,name])
  const fixtures = {
    note:["notes(title,body,page_type)","'Field notes','Collect the prints','plain'"],
    project:["notes(title,body,page_type)","'Studio','Shoot list','project'"],
    goal:["goals(title)","'Exhibit prints'"],
    habit:["habits(name,cadence)","'Stretch','daily'"],
    routine:["flow_items(title,kind,body,enabled)","'Warm up','routine','Stretch',true"],
    preview:["flow_items(title,kind,body,enabled)","'Packing','module','Bring lenses',false"],
    template:["templates(name,period_type,body)","'Checklist','none','Take a photo'"]
  }
  ids[name]={}
  for (const [type,[table,values]] of Object.entries(fixtures)){
    const row=randomUUID()
    await db.query('insert into '+table.slice(0,-1)+',user_id,id,created_at,updated_at) values ('+values+',$1,$2,$3,$3)',[id,row,seedTime])
    ids[name][type]=row
  }
}
console.log('PASS',files.length,'migrations', (await db.query('select approval_status,count(*) from account_gate group by 1')).rows)
export {people,ids}
const safe = name => {
  assert.match(name,/^[a-z][a-z0-9_]*$/)
  return '"'+name+'"'
}
export async function query(url, method, input, subject, admin, single){
  const [,kind,table] = /^\/api\/database\/(rpc|records)\/([a-z][a-z0-9_]*)$/.exec(url.pathname) ?? []
  assert.ok(table)
  const params = url.searchParams
  return db.transaction(async tx=>{
    if(admin) {
      assert.ok(kind==='rpc' && table.startsWith('connect_'))
      await tx.exec('set local role project_admin')
    } else {
      assert.ok(subject)
      await tx.exec('set local role authenticated')
      await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[subject])
    }
    const values=[]
    const bind = value => '$'+values.push(value!==null && typeof value==='object'?JSON.stringify(value):value)
    const fields = Object.keys(input)
    if(kind==='rpc'){
      assert.equal(method,'POST')
      assert.ok(admin || table.startsWith('flow_') || table==='has_complimentary_premium' || ['write_time_block','mark_notification_read','mark_all_notifications_read'].includes(table))
      const args=fields.map(k=>safe(k)+' => '+bind(input[k])).join(',')
      return (await tx.query('select public.'+safe(table)+'('+args+') as data',values)).rows[0].data
    }
    const columns=(params.get('select')??'id').split(',').map(safe).join(',')
    const filters=[]
    for(const [key,value] of params) {
      if(['order','limit','select'].includes(key)) continue
      if(value==='is.null') filters.push(safe(key)+' is null')
      else {
        assert.match(value,/^(eq|gt)\./)
        filters.push(safe(key)+(value.startsWith('eq')?' = ':' > ')+bind(value.slice(3)))
      }
    }
    const where = filters.length?' where '+filters.join(' and '):''
    const source='public.'+safe(table)
    let sql
    if(method==='GET'){
      let suffix=''
      if(params.has('order')){
        assert.equal(params.get('order'),'id.asc')
        suffix+=' order by id asc'
      }
      if(params.has('limit')) suffix+=' limit '+bind(Number(params.get('limit')))
      sql='select '+columns+' from '+source+where+suffix
    } else if(method==='POST'){
      assert.ok(!where)
      sql='insert into '+source+' ('+fields.map(safe).join(',')+') values ('+fields.map(k=>bind(input[k])).join(',')+') returning '+columns
    } else {
      assert.ok(method==='PATCH' && where)
      sql='update '+source+' set '+fields.map(k=>safe(k)+'='+bind(input[k])).join(',')+where+' returning '+columns
    }
    // PostgreSQL JSON preserves date-only columns and array values as PostgREST does.
    const rows=(await tx.query('with result as ('+sql+') select row_to_json(result) as data from result',values)).rows.map(r=>r.data)
    if(single){assert.equal(rows.length,1);return rows[0]}
    return rows
  })
}
