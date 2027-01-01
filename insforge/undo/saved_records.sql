do $$
declare
  body text := pg_get_functiondef('public.self_save(uuid,jsonb)'::regprocedure);
  original text := $q$values(k,u,'skill',s.id,was,jsonb_build_object('description',s.description,'body',s.body))
      on conflict(import_id,kind,ref) do update set after=excluded.after;$q$;
begin
  if strpos(body,original)=0 then raise exception 'Unexpected skill import'; end if;
  execute replace(body,original,$q$values(k,u,'skill',s.id,was,jsonb_build_object('description',s.description,'body',s.body));$q$);
end $$;
