-- Close the goal dashboard and keep every goal, part, item and log row in the restricted schema for reapplication.
-- Deleting an account still removes them: the foreign keys stay.
drop trigger if exists goal_board_task on public.tasks;
drop function if exists public.flow_goals(uuid,text,jsonb);
drop function if exists goal_board.task_changed();
drop function if exists goal_board.view(uuid,uuid);
drop function if exists goal_board.offer(uuid,uuid);
drop function if exists goal_board.item_view(goal_board.items);
drop function if exists goal_board.moved(jsonb,integer,integer,date);
drop function if exists goal_board.zone(uuid);
drop function if exists goal_board.repeats(public.tasks);
