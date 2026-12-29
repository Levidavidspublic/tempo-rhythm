-- Export quiet_times before rolling back if schedules should be restored later.
drop function public.reach_person(uuid,bigint);
alter function public.reach_before_quiet(uuid,bigint) rename to reach_person;
drop trigger quiet_plan on public.flow_proposals;
drop trigger quiet_hold on public.coach_outreach;
drop function public.quiet_plan(), public.quiet_hold(), public.flow_quiet(uuid,text,jsonb);
drop function public.quiet_overlap(uuid,bigint,bigint,text);
update public.coach_outreach set held=false where quiet_at is not null and held;
alter table public.coach_outreach drop column quiet_at;
do $$
declare src text := pg_get_functiondef('public.flow_habits(uuid,text,jsonb)'::regprocedure);
  before_day text := $old$d := ((statement_timestamp() at time zone zone) -
    coalesce((select edge - time '00:00' from public.quiet_times where user_id=u), interval '0'))::date;$old$;
begin
  if strpos(src,before_day)=0 then raise exception 'Unexpected habit day calculation'; end if;
  execute replace(src,before_day,$new$d := (statement_timestamp() at time zone zone)::date;$new$);
end $$;
drop table public.quiet_times;
