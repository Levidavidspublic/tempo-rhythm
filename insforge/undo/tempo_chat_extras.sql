-- Undo for 20261221070000_tempo-chat-extras.sql. Removes the function only.
-- Artifacts and chips already saved stay in messages.artifact / messages.sources (nothing is deleted).
drop function if exists public.chat_extras(uuid,text,jsonb);
