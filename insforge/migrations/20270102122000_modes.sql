-- Inherit user_preferences' approval check, owner RLS and account cascade.
alter table public.user_preferences add column tempo_mode text not null default 'standard'
  check (tempo_mode in ('simple','standard','advanced'));
grant insert(tempo_mode), update(tempo_mode) on public.user_preferences to authenticated;

-- Attach the receipt during the original insert, never by guessing the newest answer.
alter table public.messages add column mode_receipt jsonb;
create function public.mode_stamp() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  new.mode_receipt := public.transaction_note('answer_receipt');
  return new;
end $$;
revoke execute on function public.mode_stamp() from public, anon, authenticated;
create trigger mode_answer before insert on public.messages
  for each row when (new.role='assistant') execute function public.mode_stamp();

create function public.mode_thread(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare result jsonb; previous jsonb;
begin
  if op = 'save' then
    previous := public.swap_transaction_note('answer_receipt',jsonb_build_object(
      'actualModel',left(a->>'actualModel',200),'costUsd', (a->>'costUsd')::numeric
    ));
    result := public.chat_thread(u,op,a);
    perform public.swap_transaction_note('answer_receipt',previous);
  elsif op = 'open' then
    result := public.chat_thread(u,op,a);
    if result#>>'{chat,id}' is not null then
      result := jsonb_set(result,'{chat,messages}',coalesce((
        select jsonb_agg(t.msg || case when m.role='assistant' then
          coalesce(m.mode_receipt,'{}') || jsonb_build_object('provider',m.provider)
          else '{}'::jsonb end order by t.n)
        from jsonb_array_elements(result#>'{chat,messages}') with ordinality t(msg,n)
        join public.messages m on m.id=(t.msg->>'id')::uuid and m.user_id=u
          and m.conversation_id=(a->>'id')::uuid and m.deleted_at is null
      ),'[]'));
    end if;
  else raise invalid_parameter_value;
  end if;
  return result;
end $$;
revoke execute on function public.mode_thread(uuid,text,jsonb) from public,anon,authenticated;
