drop function public.connect_library(uuid,text,jsonb);
alter table public.connect_skills rename to _to_delete_connect_skills;
alter index public.connect_skills_names rename to _to_delete_connect_skills_names;
