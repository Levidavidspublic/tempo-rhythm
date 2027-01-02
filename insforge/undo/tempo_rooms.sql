-- Undo for 20261221080000_tempo-rooms.sql. Removes the room function and renames the six tables,
-- their indexes and their key indexes to _to_delete_*, so every room, message, brief and approval
-- stays (never dropped) and the migration can run again afterwards.
drop function if exists public.room(uuid,text,jsonb);
alter index if exists public.room_approvals_pending rename to _to_delete_room_approvals_pending;
alter index if exists public.room_approvals_pkey rename to _to_delete_room_approvals_pkey;
alter table if exists public.room_approvals rename to _to_delete_room_approvals;
alter index if exists public.room_briefs_pkey rename to _to_delete_room_briefs_pkey;
alter table if exists public.room_briefs rename to _to_delete_room_briefs;
alter index if exists public.room_rules_by_room rename to _to_delete_room_rules_by_room;
alter index if exists public.room_rules_pkey rename to _to_delete_room_rules_pkey;
alter table if exists public.room_rules rename to _to_delete_room_rules;
alter index if exists public.room_messages_by_room rename to _to_delete_room_messages_by_room;
alter index if exists public.room_messages_user_id_key rename to _to_delete_room_messages_user_id_key;
alter index if exists public.room_messages_pkey rename to _to_delete_room_messages_pkey;
alter table if exists public.room_messages rename to _to_delete_room_messages;
alter index if exists public.room_agents_handle_live rename to _to_delete_room_agents_handle_live;
alter index if exists public.room_agents_pkey rename to _to_delete_room_agents_pkey;
alter table if exists public.room_agents rename to _to_delete_room_agents;
alter index if exists public.rooms_by_user rename to _to_delete_rooms_by_user;
alter index if exists public.rooms_user_id_key rename to _to_delete_rooms_user_id_key;
alter index if exists public.rooms_pkey rename to _to_delete_rooms_pkey;
alter table if exists public.rooms rename to _to_delete_rooms;

-- These retained tables no longer receive person-gone on reapply.
-- Keep their deletion path tied to the account, even without the room RPC.
do $$
declare child text;
begin
  foreach child in array array['rooms','room_agents','room_messages','room_rules','room_briefs','room_approvals'] loop
    execute format('alter table if exists public.%I add constraint room_archive_owner_fk
      foreign key(user_id) references auth.users(id) on delete cascade not valid','_to_delete_'||child);
  end loop;
end $$;
