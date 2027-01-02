create table public.work_hours (
  user_id uuid primary key references auth.users on delete cascade,
  work_start text not null, work_end text not null
);
alter table public.work_hours enable row level security;
revoke all on public.work_hours from public,anon,authenticated;
do $$
declare
  body text := pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$  if op='check_time' then$old$,
     $new$  if op='work_hours' then
    if a ? 'start' or a ? 'end' then
      if not coalesce(a->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and
        a->>'end' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and a->>'start'<>a->>'end',false)
        then raise invalid_parameter_value; end if;
      perform pg_advisory_xact_lock(hashtextextended(u::text,0));
      select jsonb_build_object('start',work_start,'end',work_end) into card
        from public.work_hours where user_id=u;
      insert into public.work_hours values(u,a->>'start',a->>'end')
        on conflict(user_id) do update set work_start=excluded.work_start,work_end=excluded.work_end;
      select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'version',updated_at,
        'start',starts_at_ms,'end',ends_at_ms) order by starts_at_ms),'[]') into blocks
        from public.time_blocks where user_id=u and deleted_at is null and status='planned'
        and kind in ('break','other') and ends_at_ms>stamp;
    end if;
    return coalesce((select jsonb_build_object('start',work_start,'end',work_end,
      'before',card,'blocks',coalesce(blocks,'[]')) from public.work_hours where user_id=u),'{}');
  end if;
  if op='check_time' then$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of flow_today';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;
