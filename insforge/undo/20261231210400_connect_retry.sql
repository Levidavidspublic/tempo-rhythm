-- Restore the original shared trigger without touching queued grants.
create or replace trigger retire_account_api after delete on public.tempo_account_grants
  for each row when (old.access_token_cipher is not null) execute function public.executor_removed();
drop function public.retire_account_grant();
