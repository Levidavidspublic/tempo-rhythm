-- Keep the existing RPC, grants and account checks. Apply ordering before and after the page limit.
-- Verified accounts get page priority. Show list-only emails by date alongside them, before unverified accounts.
do $$
declare
  body text := pg_get_functiondef('public.access_delete_base(uuid,text,jsonb)'::regprocedure);
  before_text text;
  after_text text;
begin
  for before_text, after_text in values
    ($src$(a->>'windowMs')::bigint$src$, $src$coalesce(item->>'windowMs',a->>'windowMs')::bigint$src$),
    ($src$order by p.at desc,p.email$src$, $src$order by (p.id is not null and p.verified is not true),p.at desc,p.email$src$),
    ($src$order by q.at desc,q.email$src$, $src$order by q.verified desc nulls last,q.at desc,q.email$src$)
  loop
    if strpos(body,before_text)=0 then raise exception 'Unexpected access definition'; end if;
    body := replace(body,before_text,after_text);
  end loop;
  execute body;
end $$;
