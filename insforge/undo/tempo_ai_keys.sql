-- Undo for 20261221020000_tempo-ai-keys.sql. Keeps the data: the table is renamed, never dropped.
drop function public.ai_key(uuid,text,jsonb);
alter table public.ai_keys rename to _to_delete_ai_keys;
alter index public.ai_keys_user_live rename to _to_delete_ai_keys_user_live;
