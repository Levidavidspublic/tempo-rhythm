-- Forgets who confirmed and who closed the question. After a new start they are asked once more.
drop function public.age_statement(uuid,text,jsonb);
drop function public.age_settled(uuid);
drop table public.age_statements;
