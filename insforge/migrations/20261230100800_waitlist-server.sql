-- Coming-soon joins are saved by the server.
drop policy waitlist_signups_join on public.waitlist_signups;
revoke insert on public.waitlist_signups from anon;
revoke insert (email, source, approved) on public.waitlist_signups from anon;
