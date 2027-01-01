-- Null keeps the existing device choice until the person picks a value.
-- The table already limits reads, inserts and updates to the active owner.
alter table public.user_preferences
  add column larger_type boolean,
  add column friendly_letters boolean,
  add column extra_spacing boolean,
  add column less_motion boolean,
  add column warm_paper boolean,
  add column save_sound boolean;

grant insert (larger_type, friendly_letters, extra_spacing, less_motion, warm_paper, save_sound),
  update (larger_type, friendly_letters, extra_spacing, less_motion, warm_paper, save_sound)
  on public.user_preferences to authenticated;
