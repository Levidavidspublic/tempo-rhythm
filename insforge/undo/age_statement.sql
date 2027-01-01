-- The answers, the open sign-ups and the day it began stay. A new start goes on from them, and nobody is asked twice.
do $$
declare
  base text := pg_get_functiondef('public.access_delete_base(uuid,text,jsonb)'::regprocedure);
  people text := pg_get_functiondef('public.access_people()'::regprocedure);
  decide text := pg_get_functiondef('public.flow_decide_approval(uuid,text)'::regprocedure);
  added text := $s$
  if p_status = 'approved' and not public.age_settled(p_id) then raise insufficient_privilege; end if;$s$;
begin
  if strpos(base,' and public.age_settled(x.id)')=0 or strpos(people,'public.age_settled(x.id)')=0
    or strpos(decide,added)=0 then
    raise exception 'unexpected access functions';
  end if;
  execute replace(base,' and public.age_settled(x.id)','');
  execute replace(replace(people,'not (x.email_verified and public.age_settled(x.id))','not x.email_verified'),
    'x.email_verified and public.age_settled(x.id)','x.email_verified');
  execute replace(decide,added,'');
end $$;
drop function public.age_statement(uuid,text,jsonb);
drop function public.age_settled(uuid);
