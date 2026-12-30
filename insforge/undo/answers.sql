drop function public.part_answers(uuid,text,jsonb);
alter table public.messages drop column answer_reason, drop column answer_vote;
