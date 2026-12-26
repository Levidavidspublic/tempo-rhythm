-- Restore updates_person from 20261225120000. Keep every saved update and tick count.
drop trigger if exists updates_keep_rest_start on public.room_agents;
drop function if exists public.updates_keep_rest_start();

create or replace function public.updates_person(u uuid, now_ms bigint) returns integer
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  s public.update_settings;
  j public.harness_runs;
  g record;
  x public.agent_updates;
  blank public.agent_updates;
  last public.agent_updates;
  span public.agent_updates;
  draft text;
  now_heard jsonb := '{}';
  fresh bigint;
  place text;
  wrote integer;
  made integer := 0;
begin
  insert into public.update_settings(user_id,created_at,updated_at) values(u,now_ms,now_ms) on conflict do nothing;
  -- A tick beside this one leaves this person to the first.
  select * into s from public.update_settings where user_id=u for update skip locked;
  if not found then return 0; end if;

  for j in select * from public.harness_runs where user_id=u order by created_at,id loop
    x := blank;
    x.who_kind := 'job';
    x.who_id := j.id;
    x.who_key := 'job:'||j.id;
    x.name := 'Tempo';
    -- Every change of a job adds one to its version, and a finished step adds one to both. So the difference
    -- stays the same for as long as it runs, and is new each time it starts, waits or ends.
    x.run := (j.version - j.completed)::text;
    x.kind := case when j.status in ('waiting','paused') then 'needs_yes' when j.status='running' then 'start' else 'done' end;
    draft := case when j.status='done' then (public.updates_draft(u,j.id)).status end;
    if draft='undone' then x.run := x.run||'-undone'; end if;
    continue when x.kind='done' and j.updated_at < s.since
      and not exists(select from public.agent_updates where user_id=u and who_key=x.who_key);
    x.body := public.updates_job_says(j,x.kind,draft,exists(select from public.agent_updates o
      where o.user_id=u and o.who_key=x.who_key and o.kind='start'));
    wrote := public.updates_save(u,x,now_ms);
    if x.kind='start' and wrote=0 then
      select public.updates_moment(o.at,s.every_minutes,now_ms) into x.moment from public.agent_updates o
        where o.user_id=u and o.who_key=x.who_key and o.run=x.run and o.kind='start';
      if x.moment is not null then
        x.kind := 'working';
        x.body := public.updates_job_says(j,x.kind,null,true);
        wrote := public.updates_save(u,x,now_ms);
      end if;
    end if;
    made := made + wrote;
  end loop;

  for g in select * from public.updates_agents(u) order by changed,agent loop
    x := blank;
    x.who_kind := 'room';
    x.who_id := g.room;
    x.who_key := 'room:'||g.agent;
    x.handle := g.handle;
    x.name := g.name;
    x.turn := g.turn;
    place := 'in “'||public.updates_clip(g.title,60)||'”';
    fresh := g.turn - coalesce((s.heard->>g.agent::text)::bigint,g.turn);
    now_heard := now_heard || jsonb_build_object(g.agent::text,g.turn);
    -- First round: the answers that no tick has told yet, in one update. Second round: what it does now.
    for round in 1..2 loop
      continue when round=1 and (fresh <= 0
        -- The test account's reset takes its agents out of their rooms. That is no news.
        or (g.gone and public.access_is_agent(u)));
      select * into last from public.agent_updates where user_id=u and who_key=x.who_key and deleted_at is null
        order by seq desc limit 1;
      -- The stretch of work it is in: it opens with a start and closes with a done. A yes in the middle keeps it open.
      select * into span from public.agent_updates where user_id=u and who_key=x.who_key and deleted_at is null
        and kind in ('start','done') order by seq desc limit 1;
      x.run := g.turn||'.'||coalesce(last.seq,0);
      x.moment := null;
      x.ended := null;
      if round=1 then
        x.kind := 'done';
        x.ended := case when g.gone then 'gone' when g.asks or g.busy then 'idle' else g.ended end;
        if span.kind='start' then x.run := span.run; end if;
        x.body := g.name||' answered '||case when fresh > 1 then fresh||' times ' else '' end||place||'.'||case
          when g.gone then ' It is no longer there.'
          when g.asks then ''
          -- The answer is saved a moment before the status. Then this is still the turn that gave it.
          when g.busy then case when g.began > g.answered then ' It is working again.' else '' end
          when g.ended='failed' then ' After that it ran into a problem, and it is not working now.'
          when g.ended='offline' then ' After that it did not answer in time, and it is not working now.'
          else ' It is resting now.' end;
        made := made + public.updates_save(u,x,now_ms);
        continue;
      end if;
      if g.gone or not (g.asks or g.busy) then
        -- Over, or resting. An agent that said nothing yet only speaks up when something went wrong.
        x.kind := 'done';
        x.ended := case when g.gone then 'gone' else g.ended end;
        continue when case when last.id is not null and last.kind <> 'done' then false
          when g.gone or g.ended='idle' then true
          when last.id is null then g.changed < s.since
          else last.ended is not distinct from g.ended end;
        if span.kind='start' then x.run := span.run; end if;
        x.body := case
          when g.gone then g.name||' is no longer '||place||'. Its updates end here.'
          when g.ended='failed' then g.name||' ran into a problem '||place||'. It is not working now.'
          when g.ended='offline' then g.name||' did not answer in time '||place||'. It is not working now.'
          else g.name||' stopped '||place||' without a new answer. It is resting now.' end;
      elsif g.asks then
        continue when g.card is null and last.kind='needs_yes';
        x.kind := 'needs_yes';
        x.run := coalesce(g.card::text,x.run);
        x.body := g.name||' needs your yes '||place||'. Until then it waits.';
      elsif span.kind='start' and span.turn=g.turn then
        x.moment := public.updates_moment(span.at,s.every_minutes,now_ms);
        continue when x.moment is null;
        x.kind := 'working';
        x.run := span.run;
        x.body := g.name||' is still working '||place||'. It started '
          ||(now_ms-span.at)/60000||' minutes ago and has not answered yet.';
      else
        -- The turn that gave the last answer is not over yet. The next one starts with a new "working".
        continue when g.answered >= g.began;
        x.kind := 'start';
        x.body := g.name||' started '||place||'. There is no answer yet.';
      end if;
      made := made + public.updates_save(u,x,now_ms);
    end loop;
  end loop;
  update public.update_settings o set heard=now_heard where o.user_id=u and o.heard <> now_heard;
  return made;
end $$;
