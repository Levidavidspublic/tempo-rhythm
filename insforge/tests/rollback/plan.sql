-- Identical request on both sides. A timestamp alone cannot pass the
-- named-day conflict check when the task already exists.
begin;
select set_config('request.jwt.claim.sub',id::text,true),set_config('request.jwt.claim.role','authenticated',true),
  set_config('request.jwt.claims',jsonb_build_object('sub',id,'role','authenticated')::text,true)
  from auth.users where email='keeper@example.invalid';
set local role authenticated;
select public.flow_add_plan('[{"id":"00000000-0000-4000-8000-000000000075","title":"Planned","due_at":1798934400000,"due_on":"2027-01-03"}]');
commit;
