-- Undo for 20261221030000_tempo-chat-meta.sql. Keeps the data: columns are renamed, never dropped.
alter table public.messages drop constraint if exists messages_intensity_check;
alter table public.messages rename column intensity to _to_delete_intensity;
alter table public.messages rename column provider to _to_delete_provider;
alter table public.messages rename column sources to _to_delete_sources;
alter table public.messages rename column artifact to _to_delete_artifact;
alter table public.messages rename column byok to _to_delete_byok;
alter table public.conversations rename column archived_at to _to_delete_archived_at;
