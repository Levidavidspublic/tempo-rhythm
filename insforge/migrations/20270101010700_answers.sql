-- Inherit messages' existing account RLS, owner cascade and column grants.
alter table public.messages add column answer_vote smallint check (answer_vote in (-1,1)),
  add column answer_reason text check (length(answer_reason)<=240 and (answer_reason is null or answer_vote is not distinct from -1));

create function public.part_answers(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  m public.messages;
  result jsonb;
  cid uuid;
  question text;
begin
  if u is null then raise insufficient_privilege; end if;
  if op='save' then
    result := public.chat_thread(u,'save',a);
    cid := (result->>'id')::uuid;
    if cid is null then return result; end if;
    -- The new row belongs to this transaction, even for simultaneous sends.
    update public.messages set sources=a->'sources', artifact=a->'artifact'
      where user_id=u and conversation_id=cid and role='assistant'
        and xmin=pg_current_xact_id()::text::xid and content=a->>'assistant'
      returning id into strict m.id;
    return result || jsonb_build_object('answerId',m.id);
  elsif op='list' then
    return jsonb_build_object('extras',coalesce((select jsonb_agg(x) from (
      select b.id,b.artifact,b.sources,b.answer_vote as vote
      from public.messages b join public.conversations c on c.id=b.conversation_id
      where c.user_id=u and b.user_id=u and c.id=(a->>'id')::uuid and c.deleted_at is null
        and b.role='assistant' and b.deleted_at is null
      order by b.created_at desc,b.id desc limit 200) x),'[]'::jsonb));
  end if;
  select b.* into m from public.messages b join public.conversations c on c.id=b.conversation_id
    where c.user_id=u and b.user_id=u and b.id=(a->>'id')::uuid and c.deleted_at is null
      and b.role='assistant' and b.deleted_at is null;
  if not found then return '{"ok":false}'; end if;
  if op='vote' then
    update public.messages set answer_vote=nullif((a->>'vote')::smallint,0),answer_reason=a->>'reason'
      where user_id=u and id=m.id and deleted_at is null;
    return jsonb_build_object('ok',found);
  elsif op='sources' then
    select content into question from public.messages where user_id=u and conversation_id=m.conversation_id
      and role='user' and deleted_at is null and created_at=m.created_at-1 limit 1;
    return jsonb_build_object('ok',true,'question',question,'chat',m.conversation_id,'sources',
      coalesce((select jsonb_agg(chip || jsonb_build_object('date',coalesce(s.created_at,c.created_at),
        'url',(select l.url from public.source_links l where l.user_id=u and l.source_id=s.id limit 1)))
        from jsonb_array_elements(nullif(m.sources,'null')) chip
        left join public.sources s on s.user_id=u and s.id::text=chip->>'id' and chip->>'kind' in ('file','link')
        left join public.conversations c on c.user_id=u and c.id::text=chip->>'id' and c.deleted_at is null
          and chip->>'kind'='chat'),'[]'::jsonb));
  end if;
  raise invalid_parameter_value;
end $$;
revoke all on function public.part_answers(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.part_answers(uuid,text,jsonb) to project_admin;
