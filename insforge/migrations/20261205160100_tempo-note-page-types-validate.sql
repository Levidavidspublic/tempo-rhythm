-- Run after the widening migration commits, using the validation lock.
alter table public.notes
  validate constraint notes_page_type_check;
