drop function public.flow_looks(uuid,text,jsonb);
alter table public.user_preferences drop column high_contrast, drop column speech_rate,
  drop column reply_length, drop column question_limit;
do $$
declare field text;
begin
  for field in select attname from pg_attribute where attrelid='public.user_preferences'::regclass
    and col_description(attrelid,attnum)='part-looks' and not attisdropped loop
    execute format('alter table public.user_preferences drop column %I',field);
  end loop;
end $$;
