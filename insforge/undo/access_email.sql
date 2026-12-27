do $$
declare
  base text := pg_get_functiondef('public.access_delete_base(uuid,text,jsonb)'::regprocedure);
  first_pos integer := strpos(base,'  -- Begin address lock');
  last_pos integer := strpos(base,'  -- End address lock');
begin
  if first_pos=0 or last_pos<=first_pos then raise exception 'missing address lock'; end if;
  base := left(base,first_pos-1)||substr(base,last_pos+length('  -- End address lock')+1);
  first_pos := strpos(base,'    -- Begin admin check');
  last_pos := strpos(base,'    -- End admin check');
  if first_pos=0 or last_pos<=first_pos then raise exception 'missing admin check'; end if;
  execute left(base,first_pos-1)||substr(base,last_pos+length('    -- End admin check')+1);
  execute replace(pg_get_functiondef('public.access_gate_guard()'::regprocedure),
    $guard$
    perform pg_advisory_xact_lock(hashtextextended('access.email:'||lower(new.email),0));$guard$,'');
end $$;
