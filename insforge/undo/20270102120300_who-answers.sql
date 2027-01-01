drop function public.answer_settings(uuid,text,jsonb);
drop table public.answer_choices;
alter table public.ai_keys drop column catalog_at;
alter table public.harness_runs drop column tempo_once_version;
drop function public.answer_write(uuid,text,text,jsonb,jsonb);
drop function public.jobs_json(public.harness_runs);
alter function public.jobs_before_answers(public.harness_runs) rename to jobs_json;
drop function public.flow_proposal_json(public.flow_proposals);
alter function public.proposal_before_answers(public.flow_proposals) rename to flow_proposal_json;
drop trigger stamp_answer on public.messages;
drop trigger stamp_answer on public.room_messages;
drop trigger stamp_answer on public.flow_proposals;
drop trigger stamp_answer on public.harness_runs;
drop function public.stamp_answer();
alter table public.messages drop column answer_source;
alter table public.room_messages drop column answer_source;
alter table public.flow_proposals drop column answer_source;
alter table public.harness_runs drop column answer_source;
-- A partial rollback can leave the later plan column in place.
-- Detach its default before dropping the reader, keeping all recorded amounts.
do $$
begin
  if exists(select from pg_attribute where attrelid='public.ai_usage'::regclass
            and attname='plan_usd' and not attisdropped) then
    alter table public.ai_usage alter column plan_usd drop default;
  end if;
end $$;
drop function public.swap_transaction_note(text,jsonb);
drop function public.transaction_note(text);
drop table public.transaction_notes;
