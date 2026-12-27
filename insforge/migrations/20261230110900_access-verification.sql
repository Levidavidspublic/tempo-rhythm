create function public.access_first_verification() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  new.password := null;
  return new;
end $$;
revoke all on function public.access_first_verification() from public, anon, authenticated;

create trigger access_first_verification before update of email_verified on auth.users
  for each row when (old.email_verified is false and new.email_verified is true)
  execute function public.access_first_verification();
