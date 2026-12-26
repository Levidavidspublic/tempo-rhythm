-- Accept during the partial rollback, using the old validator.
do $$
declare p public.flow_proposals;
begin
  select * into strict p from public.flow_proposals where title='Return' and status='pending';
  assert public.flow_proposal(p.user_id,'accept',jsonb_build_object('id',p.id)) ? 'savedId',
    'the pending named day cannot be accepted during rollback';
end $$;
