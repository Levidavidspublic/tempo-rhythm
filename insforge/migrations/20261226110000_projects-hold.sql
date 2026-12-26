-- Projects (docs/contracts/tempo-wave.md goal 19). Additive only.
-- Undo: insforge/undo/projects_hold.sql
-- A project on hold keeps every task. resting_at is the moment it was put to rest.
alter table public.notes add column resting_at bigint;
-- Who or what a task is waiting for. Empty means it is not waiting.
alter table public.tasks add column waiting_for text;
