-- person-gone has reinstalled the normal owner cascades. Retire only
-- their temporary counterparts, leaving the same data and indexes in use.
alter table public.sources drop constraint if exists source_rollback_owner_fk;
alter table public.source_chunks drop constraint if exists source_rollback_owner_fk;
alter table public.source_links drop constraint if exists source_rollback_owner_fk;
