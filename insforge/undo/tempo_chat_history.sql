-- Undo for 20261221035000_tempo-chat-history.sql. Removes only the function; every chat and message stays.
drop function public.chat_thread(uuid,text,jsonb);
