-- Universal chat (Tempo prototype P05, TRD §3.1). Additive only: nullable columns, no backfill.
-- New message columns are written by server ops only (project_admin); the browser role keeps
-- its existing column grants, so it can read them but not write them.
alter table public.messages add column if not exists intensity text;
alter table public.messages add column if not exists provider text;
alter table public.messages add column if not exists sources jsonb;
alter table public.messages add column if not exists artifact jsonb;
alter table public.messages add column if not exists byok boolean default false;
alter table public.conversations add column if not exists archived_at bigint;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'messages_intensity_check') then
    alter table public.messages
      add constraint messages_intensity_check
      check (intensity is null or intensity in ('fast', 'think', 'super'));
  end if;
end
$$;

comment on column public.messages.intensity is 'Universal chat: fast, think or super (P05). Null for older rows.';
comment on column public.messages.byok is 'true when the answer used the person''s own AI key (P04/P05).';
comment on column public.conversations.archived_at is 'Archive time in ms. Archived chats are hidden from the main list, never deleted (P06).';
