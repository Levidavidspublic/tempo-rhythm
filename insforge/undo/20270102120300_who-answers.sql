drop function public.answer_settings(uuid,text,jsonb);
drop table public.answer_choices;
alter table public.ai_keys drop column catalog_at;
alter table public.harness_runs drop column tempo_once_version;
