-- Admin RPC only. The server supplies the approved owner and profile zone.
create function public.hands_free(u uuid, op text, thread uuid, lease uuid, zone text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  closed constant jsonb := '{"status":"closed"}';
  stamp bigint;
  local_start bigint;
  utc_start bigint;
  local_day date;
  utc_day date;
  current_call public.voice_leases;
  remaining bigint;
  used bigint;
  total bigint;
  starts bigint;
  rows_today bigint;
begin
  -- Serialize the global reservation too. Charge active calls through their
  -- generated expiry, releasing unspent time on end. Count midnight overlaps.
  perform pg_advisory_xact_lock(20270102120200);
  stamp := floor(extract(epoch from clock_timestamp()) * 1000);
  update public.voice_leases set status='ended', ended_at=expires_at,
    duration_ms=expires_at-started_at, end_reason='expired', updated_at=stamp
    where user_id=u and status='active' and expires_at<=stamp and deleted_at is null;

  select * into current_call from public.voice_leases
    where user_id=u and status='active' and deleted_at is null for update;
  if op in ('end','renew','check') then
    if current_call.id is null or current_call.id is distinct from lease
      or current_call.conversation_id is distinct from thread then return closed; end if;
    if op='end' then
      update public.voice_leases set status='ended', ended_at=stamp, duration_ms=stamp-started_at,
        end_reason='stopped', updated_at=stamp where id=lease and user_id=u;
      return closed;
    end if;
  elsif op in ('available','start') then
    if lease is not null then return closed; end if;
  else return closed;
  end if;

  if zone is null or not exists(select from public.account_gate where user_id=u
      and approval_status='approved' and is_active is not false and deleted_at is null)
    or not exists(select from public.conversations where user_id=u and id=thread
      and archived_at is null and deleted_at is null) then return closed; end if;

  if op in ('available','start') and current_call.id is not null then
    if op='available' then return '{"status":"busy"}'; end if;
    return closed;
  end if;

  if op <> 'check' then
    local_day := (to_timestamp(stamp/1000) at time zone zone)::date;
    utc_day := (to_timestamp(stamp/1000) at time zone 'UTC')::date;
    local_start := extract(epoch from local_day::timestamp at time zone zone)*1000;
    utc_start := extract(epoch from utc_day::timestamp at time zone 'UTC')*1000;
    select
      sum(finish-greatest(started_at,local_start)) filter(where user_id=u and finish>local_start),
      sum(finish-greatest(started_at,utc_start)) filter(where finish>utc_start),
      count(*) filter(where user_id=u and started_at>=local_start),
      count(*) filter(where started_at>=utc_start)
    into used,total,starts,rows_today from (
      select user_id,started_at,case when id=lease then stamp else coalesce(ended_at,expires_at) end finish
      from public.voice_leases where started_at>=least(local_start,utc_start)-900000
    ) calls;
    remaining := least(900000-coalesce(used,0),7200000-coalesce(total,0));
    if remaining<=0 or (op<>'renew' and (remaining<60000 or starts>=40 or rows_today>=5000)) then
      return '{"status":"exhausted"}';
    end if;
    if op='available' then return '{"status":"available"}'; end if;
    if op='start' then
      insert into public.voice_leases(user_id,conversation_id,client_key,language,started_at,
        last_renewal_at,date_key,utc_date_key,created_at,updated_at)
      values(u,thread,gen_random_uuid()::text,'en',stamp,stamp,local_day,utc_day,stamp,stamp)
      returning * into current_call;
    else
      -- expires_at is generated from the credited heartbeat plus 45 seconds.
      -- Keep the actual request time in updated_at and never move credit back.
      if stamp+remaining < current_call.expires_at then return '{"status":"exhausted"}'; end if;
      update public.voice_leases set last_renewal_at=least(stamp,stamp+remaining-45000),updated_at=stamp
        where id=lease and user_id=u returning * into current_call;
    end if;
  end if;
  return jsonb_build_object('status','active','id',current_call.id,'ttlMs',current_call.expires_at-stamp,
    'limitReachedAtExpiry',current_call.expires_at=current_call.started_at+900000
      or current_call.last_renewal_at<current_call.updated_at);
end $$;
revoke all on function public.hands_free(uuid,text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.hands_free(uuid,text,uuid,uuid,text) to project_admin;
