create or replace function public.flow_pages(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;
drop trigger pages_index on public.notes;
drop function public.pages_index_links(), public.pages_targets(uuid,text), public.pages_ref(public.notes);
drop table public.note_links;
