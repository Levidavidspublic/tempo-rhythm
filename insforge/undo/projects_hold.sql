-- Undo for 20261226110000_projects-hold.sql. Keeps the data: each column is renamed, never dropped.
alter table public.notes rename column resting_at to resting_at_undo;
alter table public.tasks rename column waiting_for to waiting_for_undo;
