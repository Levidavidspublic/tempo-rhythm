-- Undo 20261231310000_domains.sql. Back up domain names and filings before rollback.
drop function public.domain_labels(uuid);
drop table public.life_domains;
