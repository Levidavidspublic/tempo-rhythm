-- Run after undoing jobs_actions and jobs_limits, before reapplying either.
do $$
begin
  assert not exists (
    select from information_schema.columns
    where table_schema = 'public' and table_name = 'harness_runs' and column_name = 'limitation'
  ), 'jobs_limits undo left harness_runs.limitation';
  assert not exists (
    select from information_schema.columns
    where table_schema = 'public' and table_name = 'harness_steps' and column_name = 'action_id'
  ), 'jobs_actions undo left harness_steps.action_id';
end $$;
