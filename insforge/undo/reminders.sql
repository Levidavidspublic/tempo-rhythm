drop function public.flow_reminders(uuid,text,jsonb);
-- Retire only the ledger rows owned by this part.
delete from public.coach_outreach c using public.part_reminder_log l
 where c.id=l.id and c.user_id=l.user_id and c.once_key='reminder:'||c.id;
drop table public.part_reminder_log,public.part_reminder_mail,public.part_reminders;
