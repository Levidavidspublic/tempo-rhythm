create or replace function public.flow_access(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  me jsonb;
  target uuid := u;
  mail text := lower(btrim(a->>'email'));
begin
  if op = 'remove_address' then
    -- Use the People list's existing admin check and lock, including its agent rules.
    me := public.access_delete_base(u,'admin_list','{"limit":1}');
    if me ? 'error' then return me; end if;
    if a->'confirmed' is distinct from 'true'::jsonb or nullif(mail,'') is null then
      return jsonb_build_object('error','validation');
    end if;
    -- The person may have signed up since the list was drawn.
    if exists(select from auth.users where lower(email)=mail) then
      return jsonb_build_object('error','conflict');
    end if;
    delete from public.waitlist_signups where lower(email)=mail;
    delete from public.access_emails where email=mail;
    return jsonb_build_object('removed',true);
  end if;
  if op = 'person_here' and u = '00000000-0000-0000-0000-000000000000' then
    if a->>'id' is null then raise invalid_parameter_value; end if;
    return jsonb_build_object('here',exists(select from auth.users where id=(a->>'id')::uuid));
  end if;
  if op is null or op not in ('delete_me','delete_person') or u = '00000000-0000-0000-0000-000000000000' then
    return public.access_delete_base(u,op,a);
  end if;
  me := public.access_delete_base(u,'me','{}');
  if me ? 'error' then return me; end if;
  if me->>'state' is distinct from 'in' then return jsonb_build_object('error','approval'); end if;
  if op = 'delete_me' then
    if public.access_is_agent(u) or public.access_is_shared(u) then return jsonb_build_object('error','forbidden'); end if;
  else
    if (me->>'admin')::boolean is not true then return jsonb_build_object('error','forbidden'); end if;
    begin
      target := (a->>'id')::uuid;
    exception when invalid_text_representation then target := null; end;
    if target is null then return jsonb_build_object('error','validation'); end if;
    if target = u or (public.access_is_shared(u) and public.access_is_shared(target)) then
      return jsonb_build_object('error','forbidden'); end if;
    if not exists(select from auth.users where id=target) then return jsonb_build_object('id',target,'gone',true); end if;
  end if;
  if public.access_last_admin(target) then return jsonb_build_object('error','conflict'); end if;
  return jsonb_build_object('id',target,'gone',false);
end $$;
