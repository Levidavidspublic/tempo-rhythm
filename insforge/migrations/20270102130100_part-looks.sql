-- Undo: insforge/undo/part-looks.sql. Keep the existing owner RLS and auth.users cascade.
-- Settings can be assembled first. Mark only columns created here for rollback.
do $$
declare field text;
begin
  foreach field in array array['larger_type','friendly_letters','extra_spacing','less_motion','warm_paper','save_sound'] loop
    if not exists (select from pg_attribute where attrelid='public.user_preferences'::regclass
      and attname=field and not attisdropped) then
      execute format('alter table public.user_preferences add column %I boolean',field);
      execute format('comment on column public.user_preferences.%I is %L',field,'part-looks');
    end if;
  end loop;
end $$;

alter table public.user_preferences
  add column high_contrast boolean not null default false,
  add column speech_rate numeric not null default 1 check (speech_rate in (0.75,1,1.25,1.5)),
  add column reply_length text not null default 'short' check (reply_length in ('short','long')),
  add column question_limit smallint not null default 1 check (question_limit between 0 and 3);

create function public.flow_looks(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  p public.user_preferences%rowtype;
  tone smallint;
  prior jsonb;
  v jsonb := a->'value';
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if not exists (select from public.account_gate where user_id=u and deleted_at is null
      and coalesce(is_active,true) and approval_status='approved') then
    return '{"error":"forbidden"}';
  end if;
  if op = 'save' then
    perform pg_advisory_xact_lock(hashtextextended('looks:'||u,0));
    perform 1 from public.user_preferences where user_id=u and deleted_at is null for update;
    perform 1 from public.coach_settings where user_id=u and deleted_at is null for update;
  end if;
  select * into p from public.user_preferences where user_id=u and deleted_at is null;
  select dial into tone from public.coach_settings where user_id=u and deleted_at is null;
  prior := jsonb_build_object(
    'theme',coalesce(p.theme,'system'),'largerType',coalesce(p.larger_type,false),
    'friendlyLetters',coalesce(p.friendly_letters,false),'extraSpacing',coalesce(p.extra_spacing,false),
    'lessMotion',coalesce(p.less_motion,false),'warmPaper',coalesce(p.warm_paper,false),
    'saveSound',coalesce(p.save_sound,false),'highContrast',coalesce(p.high_contrast,false),
    'speechRate',coalesce(p.speech_rate,1),'replyLength',coalesce(p.reply_length,'short'),
    'questionLimit',coalesce(p.question_limit,1),'dial',coalesce(tone,5));
  if op='read' then return prior; end if;
  if op is distinct from 'save' or jsonb_typeof(v) is distinct from 'object' then return '{"error":"validation"}'; end if;
  if prior is distinct from a->'before' then return '{"error":"conflict"}'; end if;
  if (select count(*) from jsonb_object_keys(v)) <> 12 or exists (
    select from jsonb_each(prior) f where jsonb_typeof(v->f.key) is distinct from jsonb_typeof(f.value)
  ) or v->>'dial' !~ '^(10|[0-9])$' or v->>'questionLimit' !~ '^[0-3]$' then
    return '{"error":"validation"}';
  end if;
  insert into public.user_preferences(user_id,theme,larger_type,friendly_letters,extra_spacing,
    less_motion,warm_paper,save_sound,high_contrast,speech_rate,reply_length,question_limit)
  values(u,v->>'theme',(v->>'largerType')::boolean,(v->>'friendlyLetters')::boolean,
    (v->>'extraSpacing')::boolean,(v->>'lessMotion')::boolean,(v->>'warmPaper')::boolean,
    (v->>'saveSound')::boolean,(v->>'highContrast')::boolean,(v->>'speechRate')::numeric,
    v->>'replyLength',(v->>'questionLimit')::smallint)
  on conflict(user_id) where deleted_at is null do update set
    theme=excluded.theme,larger_type=excluded.larger_type,friendly_letters=excluded.friendly_letters,
    extra_spacing=excluded.extra_spacing,less_motion=excluded.less_motion,warm_paper=excluded.warm_paper,
    save_sound=excluded.save_sound,high_contrast=excluded.high_contrast,speech_rate=excluded.speech_rate,
    reply_length=excluded.reply_length,question_limit=excluded.question_limit,updated_at=stamp;
  if v->'dial' <> prior->'dial' then
    insert into public.coach_settings(user_id,dial,created_at,updated_at)
      values(u,(v->>'dial')::smallint,stamp,stamp)
      on conflict(user_id) where deleted_at is null do update set dial=excluded.dial,updated_at=stamp;
  end if;
  return v;
exception when check_violation then return '{"error":"validation"}';
end $$;
revoke all on function public.flow_looks(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.flow_looks(uuid,text,jsonb) to project_admin;
