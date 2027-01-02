begin;
set local role project_admin;
do $$
declare
  u uuid := gen_random_uuid();
  n uuid;
  h text := repeat('f',64);
  block jsonb := '{"type":"task","id":"blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z6","v":1,"data":{"status":"later","title":"Read","order":1,"inelastic":false}}';
  fence text := E'```json tempo\n'||block::text||E'\n```';
  prefix text := E'📚\n';
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  perform public.connect_tokens(u,'create',jsonb_build_object('name','Pages','prefix','tmcp_abc','hash',h));
  insert into public.notes(user_id,title,body,created_at,updated_at) values(u,'Notes','',1,1) returning id into n;
  assert public.flow_pages(u,'save_tasks',jsonb_build_object('noteId',n,'title','Notes','body',fence,
    'dueAt',1798934400000,'tasks',jsonb_build_array(jsonb_build_object(
      'block',block,'source',fence,'start',1,'existing',false))),'') @> '{"saved":true}';
  r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'body',prefix||fence,
    'links',jsonb_build_array(jsonb_build_object('id',block->>'id','source',fence,'start',3))));
  assert r#>>'{note,body}' is not distinct from prefix||fence,r::text;
  update public.tasks set title='Reread' where user_id=u and title='Read';
  assert exists(select from public.notes where id=n and body like prefix||'%Reread%');
end $$;
rollback;
