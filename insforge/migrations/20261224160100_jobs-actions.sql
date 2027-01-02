-- Undo with insforge/undo/jobs_actions.sql. Leave historical runs readable.
alter table public.harness_steps add column action_id text;

-- Guard the tables too: older RPC entry points must not accept bare strings.
create function public.jobs_validate_plan() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 actions constant jsonb := $actions$
 {
   "lookup": "Look for useful details in your chats and sources",
   "summarize": "Summarize the details you shared",
   "options": "List options and trade-offs",
   "questions": "Identify questions still to answer",
   "order": "Put the steps in order",
   "group": "Group related ideas",
   "checklist": "Draft a checklist from the details you shared",
   "actions": "Draft two small actions",
   "message": "Write a draft message for you to review",
   "outline": "Outline a page for you to review",
   "schedule": "Draft a schedule for you to review"
 }$actions$;
 step jsonb;
begin
 if tg_op='UPDATE' and new.plan is distinct from old.plan then
   raise invalid_parameter_value;
 end if;
 if jsonb_typeof(new.plan) is distinct from 'array' then raise invalid_parameter_value; end if;
 for step in select value from jsonb_array_elements(new.plan) loop
   if actions->(step->>'action') is null or
      step <> jsonb_build_object('action',step->>'action','text',actions->(step->>'action')) then
     raise invalid_parameter_value;
   end if;
 end loop;
 return new;
end $$;
revoke execute on function public.jobs_validate_plan() from public, anon, authenticated;
create trigger jobs_validate_plan before insert or update of plan on public.harness_runs
 for each row execute function public.jobs_validate_plan();

create function public.jobs_validate_step() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 if not exists (
   select from public.harness_runs r where r.user_id=new.user_id and r.id=new.run_id
   and r.plan->(new.position-1) = jsonb_build_object('action',new.action_id,'text',new.instruction)
 ) then raise invalid_parameter_value; end if;
 return new;
end $$;
revoke execute on function public.jobs_validate_step() from public, anon, authenticated;
create trigger jobs_validate_step before insert or update of user_id,run_id,position,action_id,instruction
 on public.harness_steps for each row execute function public.jobs_validate_step();

-- Keep the existing session checks, transitions, reads and scheduler.
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_limits;
create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 r public.harness_runs;
 stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
 if u is null then raise insufficient_privilege; end if;
 if op is distinct from 'start' then return public.jobs_limits(u,op,a); end if;
 insert into public.harness_runs(user_id,goal,done_when,plan,limitation,created_at,updated_at)
   values(u,btrim(public.flow_proposal_text(a,'goal',500,true)),
     public.flow_proposal_text(a,'doneWhen',1000),a->'plan',a->>'limitation',stamp,stamp) returning * into r;
 insert into public.harness_steps(user_id,run_id,position,action_id,instruction)
   select u,r.id,n,step->>'action',step->>'text' from jsonb_array_elements(r.plan) with ordinality p(step,n);
 return jsonb_build_object('run',public.jobs_json(r));
exception when data_exception or check_violation or not_null_violation then
 return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_jobs(uuid,text,jsonb) from public, anon, authenticated;
