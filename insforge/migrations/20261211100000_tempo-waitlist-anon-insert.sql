-- Column-level insert leaves table-level INSERT false, and the records API
-- refuses the join. Grant the table insert. The row policy still accepts
-- only a pending coming-soon row, and anon still cannot read the table.

grant insert on table public.waitlist_signups to anon;
