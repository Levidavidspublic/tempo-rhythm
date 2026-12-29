-- Undo: insforge/undo/20261230130100_domain-owner.sql
-- Refuse the migration if orphaned rows need reconciliation.
alter table public.life_domains add constraint life_domains_owner_fk
  foreign key (user_id) references auth.users(id) on delete cascade;
