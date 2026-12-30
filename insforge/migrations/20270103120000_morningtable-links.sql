-- Server-only companion to open_tasks. A repeat is a series, not a pointer
-- to one source task. Keep all other titles, including archived instances.
create function public.morning_table_links(u uuid, ids uuid[]) returns jsonb
language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  with owned as (
    select t.id,t.parent_task_id,t.repeat_cfg_id,t.project_id,t.project_name,
      to_jsonb(t)->>'list_name' as list_name
    from public.tasks t
    where t.user_id=u and t.id=any(ids) and t.deleted_at is null
      and t.status in ('todo','in_progress','done')
      and (auth.uid() is null or auth.uid()=u)
      and exists (
        select from public.account_gate g join auth.users h on h.id=g.user_id
        where g.user_id=u and g.approval_status='approved' and g.is_active is not false
          and g.deleted_at is null and h.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%'
      )
  )
  select jsonb_build_object('tasks',coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'parentTaskId',t.parent_task_id,'parentTitle',p.title,
    'repeatCfgId',t.repeat_cfg_id,'repeatTitles',series.titles,
    'projectId',t.project_id,'projectName',t.project_name,'projectTitle',project.title,
    'listName',t.list_name
  )),'[]'::jsonb))
  from owned t
  left join public.tasks p on p.user_id=u and p.id=t.parent_task_id
  left join public.task_repeat_cfgs cfg on cfg.user_id=u and cfg.id=t.repeat_cfg_id and cfg.deleted_at is null
  left join lateral (
    select jsonb_agg(r.title order by r.created_at,r.id) as titles
    from public.tasks r where r.user_id=u and r.repeat_cfg_id=cfg.id and r.id<>t.id
  ) series on cfg.id is not null
  left join lateral (
    select min(n.title) as title from public.notes n
    where n.user_id=u and n.page_type='project' and n.deleted_at is null
      and (n.id::text=lower(t.project_id) or regexp_replace(lower(btrim(n.title)),'\s+','-','g')=t.project_id)
    having count(*)=1
  ) project on t.project_id is not null
  where (t.parent_task_id is null or nullif(btrim(p.title),'') is not null)
    and (t.repeat_cfg_id is null or series.titles is not null)
    and (t.project_id is null or nullif(btrim(project.title),'') is not null)
$$;
revoke execute on function public.morning_table_links(uuid,uuid[]) from public,anon,authenticated;
