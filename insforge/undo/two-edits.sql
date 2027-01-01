-- Keep the private history table and its account cascade for reapplication.
drop function public.flow_pages(uuid,text,jsonb,text,text);
drop function public.flow_pages(uuid,text,jsonb,boolean);
drop trigger remember_words on public.notes;
drop trigger remember_words on public.tasks;
drop trigger remember_words on public.calendar_events;
drop trigger remember_words on public.goals;
drop trigger remember_words on public.habits;
drop function public.remember_words();
