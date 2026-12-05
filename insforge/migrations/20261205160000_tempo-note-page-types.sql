-- CORE-WEB-NOTES NT-07: journal entries and accepted brain dumps are notes.
-- The existing owner policies and daily/weekly uniqueness remain in force.
alter table public.notes
  drop constraint if exists notes_page_type_check,
  add constraint notes_page_type_check
    check (page_type in ('daily', 'weekly', 'project', 'plain', 'template', 'journal', 'brain-dump'));
