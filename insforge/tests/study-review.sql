begin;
set local role project_admin;
do $$
declare
  u uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  other_card uuid := gen_random_uuid();
  v bigint;
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  args jsonb;
  undo_args jsonb;
  initial jsonb := '{"rating":"knew","reviewedAt":1798754340000,"repetitions":1,"ease":2.6,"intervalDays":1,"dueOn":"2027-01-01"}';
  repeated jsonb := '{"rating":"knew","reviewedAt":1798840740000,"repetitions":2,"ease":2.7,"intervalDays":6,"dueOn":"2027-01-07"}';
  result jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u||'@example.invalid',true);
  insert into public.user_preferences(user_id,time_zone) values(u,'Asia/Jerusalem');
  insert into public.flow_items(id,user_id,kind,title,body,enabled,created_at,updated_at) values
    (c,u,'card','Question','Answer',true,1,1),
    (other_card,u,'card','Second','Answer',true,1,1),
    (gen_random_uuid(),u,'module','Module','Body',true,1,1);
  select updated_at into strict v from public.flow_items where id=c;
  args := jsonb_build_object('id',c,'version',v,'seen',null,'request',first_id,'rating','knew');
  result := public.flow_study(u,'prepare',args);
  if result is distinct from '{"zone":"Asia/Jerusalem","review":null}'::jsonb then raise exception 'prepare'; end if;
  args := args || jsonb_build_object('review',initial,'zone','Asia/Jerusalem');
  if public.flow_study(u,'rate',args)->>'seen' is distinct from first_id::text
    then raise exception 'first rating'; end if;
  if public.flow_study(u,'rate',args) is distinct from '{"replayed":true}'::jsonb
    then raise exception 'retry'; end if;
  if public.flow_study(u,'rate',args||jsonb_build_object('request',second_id))->>'error' is distinct from 'stale'
    then raise exception 'stale rating'; end if;
  result := public.flow_study(u,'list','{}');
  if jsonb_array_length(result->'items') is distinct from 2 or not (result->'items' @>
    jsonb_build_array(jsonb_build_object('id',c,'review',initial,'seen',first_id),
      jsonb_build_object('id',other_card,'review',null,'seen',null)))
    then raise exception 'reload'; end if;
  if public.flow_study(u,'rate',args||jsonb_build_object('request',second_id,'seen',first_id,
    'review',repeated))->>'seen' is distinct from second_id::text then raise exception 'repeat'; end if;
  undo_args := jsonb_build_object('id',c,'version',v,'seen',second_id,'request',gen_random_uuid());
  result := public.flow_study(u,'undo',undo_args);
  if result->'review' is distinct from initial then raise exception 'restore first'; end if;
  if public.flow_study(u,'undo',undo_args) is distinct from '{"replayed":true}'::jsonb
    then raise exception 'retry undo'; end if;
  result := public.flow_study(u,'undo',undo_args||jsonb_build_object('seen',result->'seen','request',gen_random_uuid()));
  if result->'review' is distinct from 'null'::jsonb or result->>'seen' is null then raise exception 'unrated'; end if;
  if public.flow_study(u,'prepare',args) is distinct from '{"replayed":true}'::jsonb
    or (select count(*) from public.study_reviews where user_id=u)<>4 then raise exception 'late retry'; end if;
  if public.flow_study(u,'prepare',args||jsonb_build_object('request',gen_random_uuid()))->>'error'
    is distinct from 'stale' then raise exception 'old unrated view'; end if;
  update public.flow_items set deleted_at=100 where id=c;
  if jsonb_array_length(public.flow_study(u,'list','{}')->'items') is distinct from 1
    or public.flow_study(u,'undo',undo_args)->>'error' is distinct from 'missing'
    then raise exception 'archived'; end if;
  update public.flow_items set deleted_at=null,title='Edited' where id=c;
  if public.flow_study(u,'prepare',args||jsonb_build_object('request',gen_random_uuid(),'seen',result->'seen'))->>'error'
    is distinct from 'stale' then raise exception 'edited version'; end if;
  if not exists(select from public.flow_items where id=c and title='Edited' and body='Answer')
    or (select count(*) from public.study_reviews where card_id=c)<>4 then raise exception 'restore'; end if;
end $$;
rollback;
